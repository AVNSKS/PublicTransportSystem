const functions = require('firebase-functions');
const admin = require('firebase-admin');
const express = require('express');
const cors = require('cors');

admin.initializeApp();
const db = admin.firestore();

const app = express();
app.use(cors({ origin: true }));

// Import controllers
const busController = require('./controllers/busController');
const routeController = require('./controllers/routeController');
const predictionController = require('./controllers/predictionController');
const adminController = require('./controllers/adminController');

// Import services
const etaPrediction = require('./algorithms/etaPrediction');
const gpsTracking = require('./services/gpsTracking');
const dataCollection = require('./services/dataCollection');

// API Routes
app.use('/api/buses', busController);
app.use('/api/routes', routeController);
app.use('/api/predictions', predictionController);
app.use('/api/admin', adminController);

// Export the API
exports.api = functions.https.onRequest(app);

// Scheduled functions - temporarily disabled for emulator compatibility
// exports.generatePredictions = functions.pubsub
//   .schedule('every 1 minutes')
//   .onRun(async (context) => {
//     console.log('Generating ETA predictions...');
//     await etaPrediction.generateAllPredictions();
//     return null;
//   });

// exports.collectAnalytics = functions.pubsub
//   .schedule('every 5 minutes')
//   .onRun(async (context) => {
//     console.log('Collecting analytics data...');
//     await dataCollection.collectSystemMetrics();
//     return null;
//   });

// Real-time triggers
exports.onBusLocationUpdate = functions.firestore
  .document('buses/{busId}')
  .onUpdate(async (change, context) => {
    const newValue = change.after.data();
    const previousValue = change.before.data();
    
    // Trigger ETA updates if location changed significantly
    const locationChanged = gpsTracking.hasLocationChanged(
      previousValue.location,
      newValue.location,
      100 // 100 meters threshold
    );
    
    if (locationChanged) {
      await etaPrediction.updatePredictionsForBus(context.params.busId);
    }
    
    return null;
  });

// Cleanup old data - temporarily disabled for emulator compatibility
// exports.cleanupOldData = functions.pubsub
//   .schedule('every 24 hours')
//   .onRun(async (context) => {
//     console.log('Cleaning up old predictions and analytics...');
    
//     const cutoffTime = new Date();
//     cutoffTime.setHours(cutoffTime.getHours() - 24);
    
//     // Delete old predictions
//     const oldPredictions = await db.collection('predictions')
//       .where('created_at', '<', cutoffTime)
//       .get();
    
//     const batch = db.batch();
//     oldPredictions.docs.forEach(doc => {
//       batch.delete(doc.ref);
//     });
    
//     await batch.commit();
//     console.log(`Cleaned up ${oldPredictions.size} old predictions`);
    
//     return null;
//   });

// ==================== BUSINESS ANALYTICS CLOUD FUNCTIONS ====================

// 1. Calculate RFM Score when booking is completed
exports.calculateRFMScore = functions.firestore
  .document('bookings/{bookingId}')
  .onUpdate(async (change, context) => {
    const booking = change.after.data();
    const previousBooking = change.before.data();
    
    // Only trigger when booking status changes to completed
    if (booking.status === 'completed' && previousBooking.status !== 'completed') {
      const passengerId = booking.passengerId;
      
      try {
        // Get all completed bookings for this passenger
        const bookingsSnapshot = await db.collection('bookings')
          .where('passengerId', '==', passengerId)
          .where('status', '==', 'completed')
          .orderBy('journeyDate', 'desc')
          .get();
        
        if (bookingsSnapshot.empty) return null;
        
        const bookings = bookingsSnapshot.docs.map(doc => doc.data());
        const now = Date.now();
        const lastBooking = bookings[0].journeyDate.toMillis();
        
        // Calculate RFM Metrics
        const recency = Math.floor((now - lastBooking) / (1000 * 60 * 60 * 24)); // Days since last booking
        const frequency = bookings.length; // Total number of bookings
        const monetary = bookings.reduce((sum, b) => sum + (b.amount || 0), 0); // Total spent
        
        // Determine RFM Segment
        let segment = 'Normal';
        let loyaltyTier = 'bronze';
        
        if (frequency >= 20 && monetary >= 10000 && recency < 30) {
          segment = 'VIP';
          loyaltyTier = 'platinum';
        } else if (frequency >= 10 && monetary >= 5000 && recency < 60) {
          segment = 'Regular';
          loyaltyTier = 'gold';
        } else if (frequency >= 5 && monetary >= 2000) {
          segment = 'Regular';
          loyaltyTier = 'silver';
        } else if (recency > 90 && frequency < 3) {
          segment = 'At-Risk';
        } else if (recency > 180) {
          segment = 'Lost';
        }
        
        // Update lifecycle stage based on activity
        let lifecycleStage = 'registered';
        if (frequency >= 10) {
          lifecycleStage = 'loyal';
        } else if (frequency >= 1) {
          lifecycleStage = 'customer';
        }
        
        // Update passenger document
        await db.collection('passengers').doc(passengerId).update({
          rfmScore: {
            recency: recency,
            frequency: frequency,
            monetary: monetary,
            segment: segment
          },
          loyaltyTier: loyaltyTier,
          lifecycleStage: lifecycleStage,
          totalBookings: frequency,
          totalSpent: monetary,
          lastBookingDate: admin.firestore.FieldValue.serverTimestamp(),
          lastActivityDate: admin.firestore.FieldValue.serverTimestamp()
        });
        
        console.log(`RFM Score updated for passenger ${passengerId}: ${segment} (F:${frequency}, M:${monetary}, R:${recency})`);
      } catch (error) {
        console.error('Error calculating RFM score:', error);
      }
    }
    
    return null;
  });

// 2. Calculate Customer Lifetime Value (CLV) when booking is created
exports.calculateCLV = functions.firestore
  .document('bookings/{bookingId}')
  .onCreate(async (snap, context) => {
    const booking = snap.data();
    const passengerId = booking.passengerId;
    
    try {
      // Get all bookings for this passenger
      const bookingsSnapshot = await db.collection('bookings')
        .where('passengerId', '==', passengerId)
        .get();
      
      const bookings = bookingsSnapshot.docs.map(doc => doc.data());
      const totalSpent = bookings.reduce((sum, b) => sum + (b.amount || 0), 0);
      const totalBookings = bookings.length;
      const avgBookingValue = totalBookings > 0 ? totalSpent / totalBookings : 0;
      
      // CLV Formula: Average Order Value × Purchase Frequency × Customer Lifespan Multiplier
      // Using 1.5 as projected future multiplier (assuming 50% more bookings in future)
      const clv = avgBookingValue * totalBookings * 1.5;
      
      // Update passenger document
      await db.collection('passengers').doc(passengerId).update({
        clv: Math.round(clv),
        totalSpent: totalSpent,
        totalBookings: totalBookings,
        avgBookingValue: Math.round(avgBookingValue),
        lastActivityDate: admin.firestore.FieldValue.serverTimestamp()
      });
      
      console.log(`CLV calculated for passenger ${passengerId}: ₹${Math.round(clv)}`);
    } catch (error) {
      console.error('Error calculating CLV:', error);
    }
    
    return null;
  });

// 3. Calculate NPS Score when feedback is created
exports.calculateNPS = functions.firestore
  .document('feedback/{feedbackId}')
  .onCreate(async (snap, context) => {
    const feedback = snap.data();
    const npsScore = feedback.npsScore;
    
    try {
      // Categorize NPS
      let npsCategory = 'Detractor';
      if (npsScore >= 9) {
        npsCategory = 'Promoter';
      } else if (npsScore >= 7) {
        npsCategory = 'Passive';
      }
      
      // Update feedback document with category
      await snap.ref.update({
        npsCategory: npsCategory,
        processedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      
      // Calculate overall NPS
      const allFeedbackSnapshot = await db.collection('feedback').get();
      const allFeedback = allFeedbackSnapshot.docs.map(doc => doc.data());
      
      const promoters = allFeedback.filter(f => f.npsCategory === 'Promoter').length;
      const passives = allFeedback.filter(f => f.npsCategory === 'Passive').length;
      const detractors = allFeedback.filter(f => f.npsCategory === 'Detractor').length;
      const total = allFeedback.length;
      
      // NPS Formula: ((Promoters - Detractors) / Total Responses) × 100
      const overallNPS = total > 0 ? ((promoters - detractors) / total) * 100 : 0;
      
      // Store in business metrics
      await db.collection('businessMetrics').doc('latest').set({
        npsScore: Math.round(overallNPS),
        totalResponses: total,
        promoters: promoters,
        passives: passives,
        detractors: detractors,
        promoterPercentage: total > 0 ? Math.round((promoters / total) * 100) : 0,
        detractorPercentage: total > 0 ? Math.round((detractors / total) * 100) : 0,
        lastUpdated: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      
      console.log(`NPS Score: ${Math.round(overallNPS)} (${promoters} promoters, ${detractors} detractors, ${total} total)`);
    } catch (error) {
      console.error('Error calculating NPS:', error);
    }
    
    return null;
  });

// 4. Update business metrics dashboard (aggregated stats)
exports.updateBusinessMetrics = functions.pubsub
  .schedule('every 1 hours')
  .onRun(async (context) => {
    try {
      console.log('Updating business metrics dashboard...');
      
      // Get all passengers
      const passengersSnapshot = await db.collection('passengers').get();
      const passengers = passengersSnapshot.docs.map(doc => doc.data());
      
      // Calculate RFM segment distribution
      const rfmSegments = {
        vip: passengers.filter(p => p.rfmScore?.segment === 'VIP').length,
        regular: passengers.filter(p => p.rfmScore?.segment === 'Regular').length,
        normal: passengers.filter(p => p.rfmScore?.segment === 'Normal').length,
        atRisk: passengers.filter(p => p.rfmScore?.segment === 'At-Risk').length,
        lost: passengers.filter(p => p.rfmScore?.segment === 'Lost').length,
        new: passengers.filter(p => p.rfmScore?.segment === 'New').length
      };
      
      // Calculate lifecycle stage distribution
      const lifecycleStages = {
        prospect: passengers.filter(p => p.lifecycleStage === 'prospect').length,
        registered: passengers.filter(p => p.lifecycleStage === 'registered').length,
        customer: passengers.filter(p => p.lifecycleStage === 'customer').length,
        loyal: passengers.filter(p => p.lifecycleStage === 'loyal').length
      };
      
      // Calculate average CLV
      const totalCLV = passengers.reduce((sum, p) => sum + (p.clv || 0), 0);
      const avgCLV = passengers.length > 0 ? totalCLV / passengers.length : 0;
      
      // Get channel-wise booking stats
      const bookingsSnapshot = await db.collection('bookings').get();
      const bookings = bookingsSnapshot.docs.map(doc => doc.data());
      
      const channelPerformance = {
        web: bookings.filter(b => b.channel === 'web').length,
        mobile: bookings.filter(b => b.channel === 'mobile').length,
        counter: bookings.filter(b => b.channel === 'counter').length
      };
      
      const totalRevenue = bookings.reduce((sum, b) => sum + (b.amount || 0), 0);
      
      // Update metrics document
      await db.collection('businessMetrics').doc('latest').set({
        totalPassengers: passengers.length,
        totalBookings: bookings.length,
        totalRevenue: Math.round(totalRevenue),
        avgCLV: Math.round(avgCLV),
        rfmSegments: rfmSegments,
        lifecycleStages: lifecycleStages,
        channelPerformance: channelPerformance,
        lastUpdated: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      
      console.log('Business metrics updated successfully');
    } catch (error) {
      console.error('Error updating business metrics:', error);
    }
    
    return null;
  });
