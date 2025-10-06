const admin = require('firebase-admin');
const tf = require('@tensorflow/tfjs-node');
const { GeoFirestore } = require('geofirestore');

const db = admin.firestore();
const geofirestore = new GeoFirestore(db);

class ETAPredictionEngine {
  constructor() {
    this.model = null;
    this.loadModel();
  }

  async loadModel() {
    try {
      // Load pre-trained LSTM model
      this.model = await tf.loadLayersModel('file://./models/eta-lstm-model/model.json');
      console.log('LSTM ETA prediction model loaded successfully');
    } catch (error) {
      console.error('Failed to load LSTM model:', error);
      this.useSimplePredictor = true;
    }
  }

  async generateAllPredictions() {
    try {
      const activeBuses = await this.getActiveBuses();
      const busStops = await this.getAllBusStops();
      
      console.log(`Generating predictions for ${activeBuses.length} buses and ${busStops.length} stops`);
      
      const predictions = [];
      
      for (const bus of activeBuses) {
        // Get relevant stops for this bus route
        const routeStops = busStops.filter(stop => 
          stop.routes && stop.routes.includes(bus.route_id)
        );
        
        for (const stop of routeStops) {
          const prediction = await this.predictArrivalTime(bus, stop);
          if (prediction && prediction.delay_minutes <= 60) { // Only predictions within 1 hour
            predictions.push(prediction);
          }
        }
      }
      
      // Batch write predictions
      await this.savePredictions(predictions);
      console.log(`Generated ${predictions.length} ETA predictions`);
      
    } catch (error) {
      console.error('Error generating predictions:', error);
    }
  }

  async predictArrivalTime(bus, stop) {
    try {
      if (this.model && !this.useSimplePredictor) {
        return await this.lstmPredict(bus, stop);
      } else {
        return this.simplePredict(bus, stop);
      }
    } catch (error) {
      console.error('Prediction error:', error);
      return this.simplePredict(bus, stop);
    }
  }

  async lstmPredict(bus, stop) {
    try {
      // Prepare comprehensive feature set for LSTM
      const features = await this.prepareAdvancedFeatures(bus, stop);
      
      if (!features || features.length === 0) {
        return this.simplePredict(bus, stop);
      }
      
      // Create sequence for LSTM (using last 10 time steps)
      const sequence = await this.createTimeSequence(bus, stop, 10);
      
      // Normalize features
      const normalizedSequence = this.normalizeSequence(sequence);
      
      // Create tensor input [batch, timesteps, features]
      const inputTensor = tf.tensor3d([normalizedSequence], [1, normalizedSequence.length, normalizedSequence[0].length]);
      
      // Make prediction
      const prediction = this.model.predict(inputTensor);
      const predictionValue = await prediction.data();
      
      // Clean up tensors
      inputTensor.dispose();
      prediction.dispose();
      
      // Convert prediction to meaningful time
      const etaMinutes = Math.max(1, Math.round(predictionValue[0] * 120)); // Scale to max 120 minutes
      const currentTime = new Date();
      const arrivalTime = new Date(currentTime.getTime() + etaMinutes * 60000);
      
      return {
        bus_id: bus.id,
        stop_id: stop.id,
        predicted_arrival: arrivalTime,
        confidence: this.calculateConfidence(features),
        delay_minutes: etaMinutes,
        method: 'LSTM',
        features_used: features.length
      };
      
    } catch (error) {
      console.error('LSTM prediction failed:', error);
      return this.simplePredict(bus, stop);
    }
  }

  async prepareAdvancedFeatures(bus, stop) {
    const currentTime = new Date();
    const busLocation = { lat: bus.location.latitude, lng: bus.location.longitude };
    const stopLocation = { lat: stop.location.latitude, lng: stop.location.longitude };
    
    // Spatial features
    const distance = this.calculateDistance(busLocation, stopLocation);
    const bearing = this.calculateBearing(busLocation, stopLocation);
    
    // Temporal features
    const timeFeatures = {
      hour: currentTime.getHours() / 24,
      minute: currentTime.getMinutes() / 60,
      dayOfWeek: currentTime.getDay() / 7,
      dayOfMonth: currentTime.getDate() / 31,
      month: currentTime.getMonth() / 12,
      isWeekend: currentTime.getDay() === 0 || currentTime.getDay() === 6 ? 1 : 0
    };
    
    // Traffic and historical data
    const historicalData = await this.getHistoricalPerformance(bus.route_id, stop.id, currentTime);
    const trafficData = await this.getCurrentTrafficData(busLocation, stopLocation);
    
    // Bus state features
    const busFeatures = {
      speed: bus.speed / 100, // Normalize to 0-1 (assuming max 100 km/h)
      loadFactor: bus.current_load / bus.capacity,
      dwellTime: historicalData.avgDwellTime / 300, // Normalize dwell time (max 5 min)
      headway: await this.getHeadway(bus)
    };
    
    // Weather features (simplified)
    const weatherFeatures = await this.getWeatherFeatures();
    
    // Event features (holidays, special events)
    const eventFeatures = await this.getEventFeatures(currentTime);
    
    const features = [
      // Spatial (4 features)
      distance / 20000, // Normalize distance (max 20km)
      bearing / 360,
      busLocation.lat / 90,
      busLocation.lng / 180,
      
      // Temporal (6 features)
      timeFeatures.hour,
      timeFeatures.minute,
      timeFeatures.dayOfWeek,
      timeFeatures.dayOfMonth,
      timeFeatures.month,
      timeFeatures.isWeekend,
      
      // Historical (4 features)
      historicalData.avgDelay / 1800, // Normalize to 30 min max
      historicalData.reliability,
      historicalData.avgSpeed / 50,
      historicalData.onTimePerformance,
      
      // Traffic (3 features)
      trafficData.congestionLevel,
      trafficData.averageSpeed / 60,
      trafficData.incidents,
      
      // Bus state (4 features)
      busFeatures.speed,
      busFeatures.loadFactor,
      busFeatures.dwellTime,
      busFeatures.headway,
      
      // Weather (3 features)
      weatherFeatures.temperature / 50, // Normalize temperature
      weatherFeatures.precipitation,
      weatherFeatures.windSpeed / 50,
      
      // Events (2 features)
      eventFeatures.isHoliday ? 1 : 0,
      eventFeatures.eventImpact
    ];
    
    return features.filter(f => !isNaN(f) && isFinite(f));
  }

  async createTimeSequence(bus, stop, sequenceLength) {
    try {
      // Get historical data points for the last few time periods
      const historicalPoints = await this.getHistoricalSequence(bus.route_id, stop.id, sequenceLength);
      
      if (historicalPoints.length < sequenceLength) {
        // Pad with current features if not enough history
        const currentFeatures = await this.prepareAdvancedFeatures(bus, stop);
        const sequence = [];
        
        for (let i = 0; i < sequenceLength; i++) {
          if (i < historicalPoints.length) {
            sequence.push(historicalPoints[i]);
          } else {
            sequence.push(currentFeatures);
          }
        }
        
        return sequence;
      }
      
      return historicalPoints;
    } catch (error) {
      console.error('Error creating time sequence:', error);
      // Fallback to repeated current features
      const currentFeatures = await this.prepareAdvancedFeatures(bus, stop);
      return Array(sequenceLength).fill(currentFeatures);
    }
  }

  normalizeSequence(sequence) {
    // Min-max normalization for each feature across the sequence
    if (!sequence || sequence.length === 0) return [];
    
    const featureCount = sequence[0].length;
    const normalizedSequence = [];
    
    for (let i = 0; i < sequence.length; i++) {
      const normalizedPoint = [];
      for (let j = 0; j < featureCount; j++) {
        const value = sequence[i][j];
        // Simple normalization ensuring values are between 0 and 1
        normalizedPoint.push(Math.max(0, Math.min(1, value)));
      }
      normalizedSequence.push(normalizedPoint);
    }
    
    return normalizedSequence;
  }

  async simplePredict(bus, stop) {
    const busLocation = { lat: bus.location.latitude, lng: bus.location.longitude };
    const stopLocation = { lat: stop.location.latitude, lng: stop.location.longitude };
    
    const distance = this.calculateDistance(busLocation, stopLocation);
    const currentSpeed = bus.speed > 5 ? bus.speed : 25; // Default to 25 km/h if speed is too low
    
    // Base travel time
    let baseTime = (distance / 1000) / currentSpeed * 60; // Convert to minutes
    
    // Apply traffic factor based on time of day
    const trafficFactor = this.getTrafficFactor();
    
    // Apply load factor (more passengers = slower)
    const loadFactor = 1 + (bus.current_load / bus.capacity) * 0.2; // Up to 20% slower when full
    
    // Apply stop sequence factor (stops between current and target)
    const stopSequenceFactor = await this.estimateIntermediateStops(bus, stop);
    
    const totalTime = baseTime * trafficFactor * loadFactor + stopSequenceFactor;
    const etaMinutes = Math.max(1, Math.round(totalTime));
    
    const currentTime = new Date();
    const arrivalTime = new Date(currentTime.getTime() + etaMinutes * 60000);
    
    return {
      bus_id: bus.id,
      stop_id: stop.id,
      predicted_arrival: arrivalTime,
      confidence: 0.7, // Lower confidence for simple prediction
      delay_minutes: etaMinutes,
      method: 'Simple',
      factors: {
        baseTime,
        trafficFactor,
        loadFactor,
        stopSequenceFactor
      }
    };
  }

  calculateDistance(pos1, pos2) {
    const R = 6371e3; // Earth's radius in meters
    const φ1 = pos1.lat * Math.PI / 180;
    const φ2 = pos2.lat * Math.PI / 180;
    const Δφ = (pos2.lat - pos1.lat) * Math.PI / 180;
    const Δλ = (pos2.lng - pos1.lng) * Math.PI / 180;

    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

    return R * c;
  }

  calculateBearing(pos1, pos2) {
    const φ1 = pos1.lat * Math.PI / 180;
    const φ2 = pos2.lat * Math.PI / 180;
    const Δλ = (pos2.lng - pos1.lng) * Math.PI / 180;
    
    const x = Math.sin(Δλ) * Math.cos(φ2);
    const y = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    
    const θ = Math.atan2(x, y);
    
    return (θ * 180 / Math.PI + 360) % 360; // Convert to degrees
  }

  getTrafficFactor() {
    const hour = new Date().getHours();
    
    // Peak morning hours
    if (hour >= 7 && hour <= 9) return 1.8;
    
    // Peak evening hours  
    if (hour >= 17 && hour <= 19) return 1.6;
    
    // Moderate traffic
    if ((hour >= 10 && hour <= 16) || (hour >= 20 && hour <= 22)) return 1.2;
    
    // Low traffic (night/early morning)
    if (hour >= 23 || hour <= 6) return 0.7;
    
    return 1.0;
  }

  async estimateIntermediateStops(bus, targetStop) {
    try {
      // Get the route information
      const routeDoc = await db.collection('routes').doc(bus.route_id).get();
      
      if (!routeDoc.exists) return 0;
      
      const route = routeDoc.data();
      const stops = route.stops || [];
      
      // Find current position in route and target stop position
      const targetIndex = stops.indexOf(targetStop.id);
      
      if (targetIndex === -1) return 0;
      
      // Estimate number of stops based on distance and route
      // This is a simplified calculation - in production you'd use actual route data
      const estimatedStops = Math.max(0, Math.floor(targetIndex * 0.8)); // Assume 80% of stops are hit
      
      return estimatedStops * 2; // 2 minutes per stop on average
      
    } catch (error) {
      console.error('Error estimating intermediate stops:', error);
      return 0;
    }
  }

  calculateConfidence(features) {
    if (!features || features.length === 0) return 0.5;
    
    // Confidence based on data completeness and quality
    const dataCompleteness = features.filter(f => !isNaN(f) && isFinite(f)).length / features.length;
    
    // Base confidence on model type and data quality
    const modelConfidence = this.model ? 0.9 : 0.7;
    const finalConfidence = dataCompleteness * modelConfidence;
    
    return Math.max(0.3, Math.min(0.95, finalConfidence));
  }

  async getActiveBuses() {
    const snapshot = await db.collection('buses')
      .where('status', '==', 'active')
      .get();
    
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async getAllBusStops() {
    const snapshot = await db.collection('stops').get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  async getHistoricalPerformance(routeId, stopId, currentTime) {
    try {
      const dayOfWeek = currentTime.getDay();
      const hour = currentTime.getHours();
      
      // Query historical performance for similar time periods
      const snapshot = await db.collection('analytics')
        .where('route_id', '==', routeId)
        .where('stop_id', '==', stopId)
        .where('day_of_week', '==', dayOfWeek)
        .where('hour', '==', hour)
        .orderBy('date', 'desc')
        .limit(30) // Last 30 similar time periods
        .get();
      
      if (snapshot.empty) {
        return {
          avgDelay: 0,
          reliability: 0.7,
          avgSpeed: 25,
          onTimePerformance: 0.7,
          avgDwellTime: 60
        };
      }
      
      let totalDelay = 0;
      let onTimeCount = 0;
      let totalSpeed = 0;
      let totalDwellTime = 0;
      let count = 0;
      
      snapshot.forEach(doc => {
        const data = doc.data();
        totalDelay += data.delay || 0;
        onTimeCount += (data.delay <= 300) ? 1 : 0; // On time if delay <= 5 minutes
        totalSpeed += data.avg_speed || 25;
        totalDwellTime += data.dwell_time || 60;
        count++;
      });
      
      return {
        avgDelay: count > 0 ? totalDelay / count : 0,
        reliability: count > 0 ? onTimeCount / count : 0.7,
        avgSpeed: count > 0 ? totalSpeed / count : 25,
        onTimePerformance: count > 0 ? onTimeCount / count : 0.7,
        avgDwellTime: count > 0 ? totalDwellTime / count : 60
      };
      
    } catch (error) {
      console.error('Error getting historical performance:', error);
      return {
        avgDelay: 0,
        reliability: 0.7,
        avgSpeed: 25,
        onTimePerformance: 0.7,
        avgDwellTime: 60
      };
    }
  }

  async getCurrentTrafficData(origin, destination) {
    // Simplified traffic data - in production, integrate with traffic APIs
    const hour = new Date().getHours();
    
    let congestionLevel = 0.3; // Low congestion
    let averageSpeed = 40;
    let incidents = 0;
    
    // Peak hours adjustment
    if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
      congestionLevel = 0.8;
      averageSpeed = 20;
      incidents = Math.random() > 0.7 ? 1 : 0;
    } else if ((hour >= 10 && hour <= 16) || (hour >= 20 && hour <= 22)) {
      congestionLevel = 0.5;
      averageSpeed = 30;
      incidents = Math.random() > 0.9 ? 1 : 0;
    }
    
    return {
      congestionLevel,
      averageSpeed,
      incidents
    };
  }

  async getWeatherFeatures() {
    // Simplified weather - in production, integrate with weather API
    return {
      temperature: 25, // Celsius
      precipitation: 0, // 0-1 scale
      windSpeed: 10 // km/h
    };
  }

  async getEventFeatures(currentTime) {
    // Simplified events - in production, integrate with events API
    const holidays = [
      new Date(2024, 0, 1), // New Year
      new Date(2024, 7, 15), // Independence Day
      // Add more holidays
    ];
    
    const isHoliday = holidays.some(holiday => 
      holiday.toDateString() === currentTime.toDateString()
    );
    
    return {
      isHoliday,
      eventImpact: isHoliday ? 0.5 : 0 // Reduced traffic on holidays
    };
  }

  async getHeadway(bus) {
    try {
      // Get other buses on the same route
      const snapshot = await db.collection('buses')
        .where('route_id', '==', bus.route_id)
        .where('status', '==', 'active')
        .get();
      
      if (snapshot.size <= 1) return 1.0; // Only one bus, return neutral value
      
      const buses = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const currentBus = buses.find(b => b.id === bus.id);
      
      if (!currentBus) return 1.0;
      
      // Calculate distance to nearest bus
      let minDistance = Infinity;
      
      buses.forEach(otherBus => {
        if (otherBus.id !== bus.id) {
          const distance = this.calculateDistance(
            { lat: currentBus.location.latitude, lng: currentBus.location.longitude },
            { lat: otherBus.location.latitude, lng: otherBus.location.longitude }
          );
          
          minDistance = Math.min(minDistance, distance);
        }
      });
      
      // Normalize headway (closer buses = higher value)
      return Math.min(1.0, minDistance / 5000); // Normalize to 5km max distance
      
    } catch (error) {
      console.error('Error calculating headway:', error);
      return 1.0;
    }
  }

  async getHistoricalSequence(routeId, stopId, length) {
    // This would fetch historical feature sequences for LSTM training
    // Simplified implementation - in production, maintain a time series database
    return [];
  }

  async savePredictions(predictions) {
    try {
      const batch = db.batch();
      const timestamp = admin.firestore.FieldValue.serverTimestamp();
      
      // First, delete old predictions for these bus-stop combinations
      for (const prediction of predictions) {
        const oldPredictions = await db.collection('predictions')
          .where('bus_id', '==', prediction.bus_id)
          .where('stop_id', '==', prediction.stop_id)
          .get();
        
        oldPredictions.docs.forEach(doc => {
          batch.delete(doc.ref);
        });
      }
      
      // Add new predictions
      predictions.forEach(prediction => {
        const docRef = db.collection('predictions').doc();
        batch.set(docRef, {
          ...prediction,
          created_at: timestamp,
          updated_at: timestamp
        });
      });
      
      await batch.commit();
      
    } catch (error) {
      console.error('Error saving predictions:', error);
    }
  }

  async updatePredictionsForBus(busId) {
    try {
      const busDoc = await db.collection('buses').doc(busId).get();
      
      if (!busDoc.exists) return;
      
      const bus = { id: busDoc.id, ...busDoc.data() };
      
      // Get stops for this route
      const stopsSnapshot = await db.collection('stops')
        .where('routes', 'array-contains', bus.route_id)
        .get();
      
      const predictions = [];
      
      for (const stopDoc of stopsSnapshot.docs) {
        const stop = { id: stopDoc.id, ...stopDoc.data() };
        const prediction = await this.predictArrivalTime(bus, stop);
        
        if (prediction && prediction.delay_minutes <= 60) {
          predictions.push(prediction);
        }
      }
      
      await this.savePredictions(predictions);
      console.log(`Updated ${predictions.length} predictions for bus ${busId}`);
      
    } catch (error) {
      console.error('Error updating predictions for bus:', error);
    }
  }
}

module.exports = new ETAPredictionEngine();
