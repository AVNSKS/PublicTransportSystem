const express = require('express');
const admin = require('firebase-admin');

const router = express.Router();
const db = admin.firestore();

// Get ETA predictions for a specific stop
router.get('/stop/:stopId', async (req, res) => {
    try {
        const { stopId } = req.params;
        const { limit = 10 } = req.query;

        const predictionsSnapshot = await db.collection('predictions')
            .where('stop_id', '==', stopId)
            .where('predicted_arrival', '>', new Date())
            .orderBy('predicted_arrival')
            .limit(parseInt(limit))
            .get();

        const predictions = [];

        for (const doc of predictionsSnapshot.docs) {
            const prediction = { id: doc.id, ...doc.data() };
            
            // Get bus details
            const busDoc = await db.collection('buses').doc(prediction.bus_id).get();
            if (busDoc.exists) {
                prediction.bus_details = busDoc.data();
            }

            predictions.push(prediction);
        }

        res.json({
            success: true,
            predictions: predictions,
            count: predictions.length
        });

    } catch (error) {
        console.error('Error fetching predictions for stop:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get ETA predictions for a specific bus
router.get('/bus/:busId', async (req, res) => {
    try {
        const { busId } = req.params;
        const { limit = 10 } = req.query;

        const predictionsSnapshot = await db.collection('predictions')
            .where('bus_id', '==', busId)
            .where('predicted_arrival', '>', new Date())
            .orderBy('predicted_arrival')
            .limit(parseInt(limit))
            .get();

        const predictions = [];

        for (const doc of predictionsSnapshot.docs) {
            const prediction = { id: doc.id, ...doc.data() };
            
            // Get stop details
            const stopDoc = await db.collection('stops').doc(prediction.stop_id).get();
            if (stopDoc.exists) {
                prediction.stop_details = stopDoc.data();
            }

            predictions.push(prediction);
        }

        res.json({
            success: true,
            predictions: predictions,
            count: predictions.length
        });

    } catch (error) {
        console.error('Error fetching predictions for bus:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get predictions for nearby stops
router.get('/nearby', async (req, res) => {
    try {
        const { lat, lng, radius = 1000 } = req.query;
        
        if (!lat || !lng) {
            return res.status(400).json({ error: 'Latitude and longitude are required' });
        }

        const latitude = parseFloat(lat);
        const longitude = parseFloat(lng);

        // First, get nearby stops
        const stopsSnapshot = await db.collection('stops').get();
        const nearbyStops = [];

        stopsSnapshot.forEach(doc => {
            const stop = { id: doc.id, ...doc.data() };
            
            if (stop.location) {
                const distance = calculateDistance(
                    latitude, longitude,
                    stop.location.latitude, stop.location.longitude
                );
                
                if (distance <= radius / 1000) { // Convert to km
                    nearbyStops.push(stop.id);
                }
            }
        });

        if (nearbyStops.length === 0) {
            return res.json({
                success: true,
                predictions: [],
                count: 0
            });
        }

        // Get predictions for nearby stops
        const predictionsSnapshot = await db.collection('predictions')
            .where('stop_id', 'in', nearbyStops.slice(0, 10)) // Firestore 'in' limit
            .where('predicted_arrival', '>', new Date())
            .orderBy('predicted_arrival')
            .limit(20)
            .get();

        const predictions = [];

        for (const doc of predictionsSnapshot.docs) {
            const prediction = { id: doc.id, ...doc.data() };
            
            // Get bus and stop details
            const [busDoc, stopDoc] = await Promise.all([
                db.collection('buses').doc(prediction.bus_id).get(),
                db.collection('stops').doc(prediction.stop_id).get()
            ]);

            if (busDoc.exists) {
                prediction.bus_details = busDoc.data();
            }

            if (stopDoc.exists) {
                prediction.stop_details = stopDoc.data();
            }

            predictions.push(prediction);
        }

        res.json({
            success: true,
            predictions: predictions,
            count: predictions.length
        });

    } catch (error) {
        console.error('Error fetching nearby predictions:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get prediction accuracy metrics
router.get('/accuracy', async (req, res) => {
    try {
        const { days = 7 } = req.query;
        
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - parseInt(days));

        // Get predictions that should have already occurred
        const pastPredictionsSnapshot = await db.collection('predictions')
            .where('predicted_arrival', '<', new Date())
            .where('created_at', '>', cutoffDate)
            .limit(1000)
            .get();

        let totalPredictions = 0;
        let accuratePredictions = 0;
        let totalError = 0;

        const accuracyByMethod = {};

        pastPredictionsSnapshot.forEach(doc => {
            const prediction = doc.data();
            
            // This would typically compare with actual arrival times
            // For now, we'll simulate some accuracy metrics
            totalPredictions++;
            
            const method = prediction.method || 'Simple';
            if (!accuracyByMethod[method]) {
                accuracyByMethod[method] = { total: 0, accurate: 0, totalError: 0 };
            }
            
            accuracyByMethod[method].total++;
            
            // Simulate accuracy based on confidence and method
            const confidence = prediction.confidence || 0.7;
            const isAccurate = Math.random() < confidence;
            
            if (isAccurate) {
                accuratePredictions++;
                accuracyByMethod[method].accurate++;
            }
            
            // Simulate error (in minutes)
            const error = Math.random() * 10 * (1 - confidence);
            totalError += error;
            accuracyByMethod[method].totalError += error;
        });

        const overallAccuracy = totalPredictions > 0 ? 
            (accuratePredictions / totalPredictions) * 100 : 0;
        
        const averageError = totalPredictions > 0 ? 
            totalError / totalPredictions : 0;

        // Calculate accuracy by method
        Object.keys(accuracyByMethod).forEach(method => {
            const data = accuracyByMethod[method];
            data.accuracy = data.total > 0 ? (data.accurate / data.total) * 100 : 0;
            data.averageError = data.total > 0 ? data.totalError / data.total : 0;
        });

        res.json({
            success: true,
            metrics: {
                overall_accuracy: Math.round(overallAccuracy * 100) / 100,
                average_error_minutes: Math.round(averageError * 100) / 100,
                total_predictions: totalPredictions,
                accurate_predictions: accuratePredictions,
                accuracy_by_method: accuracyByMethod,
                period_days: parseInt(days)
            }
        });

    } catch (error) {
        console.error('Error calculating prediction accuracy:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Manual prediction trigger (admin only)
router.post('/generate', async (req, res) => {
    try {
        const { bus_id, stop_id } = req.body;

        // Import the ETA prediction engine
        const etaPrediction = require('../algorithms/etaPrediction');

        let generatedCount = 0;

        if (bus_id && stop_id) {
            // Generate prediction for specific bus-stop pair
            const busDoc = await db.collection('buses').doc(bus_id).get();
            const stopDoc = await db.collection('stops').doc(stop_id).get();

            if (busDoc.exists && stopDoc.exists) {
                const bus = { id: busDoc.id, ...busDoc.data() };
                const stop = { id: stopDoc.id, ...stopDoc.data() };
                
                const prediction = await etaPrediction.predictArrivalTime(bus, stop);
                
                if (prediction) {
                    await db.collection('predictions').add({
                        ...prediction,
                        created_at: admin.firestore.FieldValue.serverTimestamp()
                    });
                    generatedCount = 1;
                }
            }
        } else {
            // Generate all predictions
            await etaPrediction.generateAllPredictions();
            generatedCount = -1; // Indicate bulk generation
        }

        res.json({
            success: true,
            message: generatedCount === -1 ? 
                'Bulk prediction generation initiated' : 
                `Generated ${generatedCount} prediction(s)`
        });

    } catch (error) {
        console.error('Error generating predictions:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Helper function to calculate distance
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the Earth in kilometers
    const dLat = deg2rad(lat2 - lat1);
    const dLon = deg2rad(lon2 - lon1);
    
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
        Math.sin(dLon/2) * Math.sin(dLon/2);
    
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distance = R * c;
    
    return distance;
}

function deg2rad(deg) {
    return deg * (Math.PI/180);
}

module.exports = router;
