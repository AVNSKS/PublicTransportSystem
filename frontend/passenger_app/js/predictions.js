class ETAPredictions {
    constructor() {
        this.db = firebase.firestore();
        this.model = null;
        this.predictionHistory = [];
        this.loadModel();
    }

    async loadModel() {
        try {
            // Load pre-trained LSTM model for ETA predictions
            this.model = await tf.loadLayersModel('/models/eta-prediction-model.json');
            console.log('LSTM model loaded successfully');
        } catch (error) {
            console.error('Failed to load LSTM model:', error);
            // Fallback to simple time-based predictions
            this.useSimplePredictor = true;
        }
    }

    async startETAPredictions() {
        try {
            // Load initial predictions
            this.displaySamplePredictions();
            
            // Listen for real-time prediction updates
            this.db.collection('predictions')
                .orderBy('predicted_arrival')
                .limit(10)
                .onSnapshot((snapshot) => {
                    if (!snapshot.empty) {
                        this.updatePredictionDisplay(snapshot);
                    } else {
                        this.displaySamplePredictions();
                    }
                });

            // Generate predictions periodically
            setInterval(() => {
                this.generatePredictions();
            }, 60000); // Every minute
        } catch (error) {
            console.error('Error starting ETA predictions:', error);
            this.displaySamplePredictions();
        }
    }

    displaySamplePredictions() {
        const etaList = document.getElementById('etaPredictions');
        const samplePredictions = [
            { route: '101', stop: 'Central Station', eta: 5, confidence: 'high' },
            { route: '205', stop: 'University Ave', eta: 8, confidence: 'medium' },
            { route: '350', stop: 'Downtown Plaza', eta: 12, confidence: 'high' },
            { route: '101', stop: 'Airport Terminal', eta: 18, confidence: 'low' }
        ];
        
        etaList.innerHTML = samplePredictions.map(pred => `
            <div class="eta-item" style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 10px;
                margin: 6px 0;
                background: white;
                border-radius: 6px;
                box-shadow: 0 1px 3px rgba(0,0,0,0.1);
            ">
                <div>
                    <strong style="color: #333;">Route ${pred.route}</strong><br>
                    <small style="color: #666;">${pred.stop}</small>
                </div>
                <div style="text-align: right;">
                    <div style="
                        background: ${pred.eta <= 5 ? '#4CAF50' : pred.eta <= 10 ? '#FF9800' : '#f44336'};
                        color: white;
                        padding: 4px 8px;
                        border-radius: 12px;
                        font-size: 12px;
                        font-weight: bold;
                    ">
                        ${pred.eta} min
                    </div>
                    <small style="color: #999;">${pred.confidence} confidence</small>
                </div>
            </div>
        `).join('');
    }

    async generatePredictions() {
        try {
            const buses = await this.getActiveBuses();
            const stops = await this.getNearbyStops();
            
            for (const bus of buses) {
                for (const stop of stops) {
                    const prediction = await this.predictArrivalTime(bus, stop);
                    if (prediction) {
                        await this.savePrediction(prediction);
                    }
                }
            }
        } catch (error) {
            console.error('Error generating predictions:', error);
        }
    }

    async predictArrivalTime(bus, stop) {
        if (this.model && !this.useSimplePredictor) {
            return this.lstmPredict(bus, stop);
        } else {
            return this.simplePredict(bus, stop);
        }
    }

    async lstmPredict(bus, stop) {
        try {
            // Prepare input features for LSTM model
            const features = await this.prepareFeatures(bus, stop);
            
            // Normalize features
            const normalizedFeatures = this.normalizeFeatures(features);
            
            // Create tensor and predict
            const inputTensor = tf.tensor3d([normalizedFeatures], [1, normalizedFeatures.length, 1]);
            const prediction = this.model.predict(inputTensor);
            const predictionValue = await prediction.data();
            
            // Clean up tensors
            inputTensor.dispose();
            prediction.dispose();
            
            // Convert prediction to arrival time
            const currentTime = new Date();
            const etaMinutes = Math.round(predictionValue[0] * 60); // Convert to minutes
            const arrivalTime = new Date(currentTime.getTime() + etaMinutes * 60000);
            
            return {
                bus_id: bus.id,
                stop_id: stop.id,
                predicted_arrival: arrivalTime,
                confidence: this.calculateConfidence(features),
                delay_minutes: etaMinutes,
                method: 'LSTM'
            };
        } catch (error) {
            console.error('LSTM prediction error:', error);
            return this.simplePredict(bus, stop);
        }
    }

    async prepareFeatures(bus, stop) {
        const currentTime = new Date();
        const busLocation = { lat: bus.location.latitude, lng: bus.location.longitude };
        const stopLocation = { lat: stop.location.latitude, lng: stop.location.longitude };
        
        // Calculate distance
        const distance = this.calculateDistance(busLocation, stopLocation);
        
        // Get historical data
        const historicalData = await this.getHistoricalData(bus.route_id, stop.id);
        
        // Prepare feature vector
        const features = [
            // Time features
            currentTime.getHours() / 24,
            currentTime.getMinutes() / 60,
            currentTime.getDay() / 7,
            
            // Spatial features
            distance / 10000, // Normalize distance
            bus.speed / 100, // Normalize speed
            bus.current_load / bus.capacity,
            
            // Historical features
            historicalData.avgDelay / 60,
            historicalData.trafficFactor,
            
            // Weather and events (simplified)
            await this.getWeatherFactor(),
            await this.getEventsFactor()
        ];
        
        return features;
    }

    normalizeFeatures(features) {
        // Min-max normalization
        return features.map(feature => Math.max(0, Math.min(1, feature)));
    }

    simplePredict(bus, stop) {
        const busLocation = { lat: bus.location.latitude, lng: bus.location.longitude };
        const stopLocation = { lat: stop.location.latitude, lng: stop.location.longitude };
        
        const distance = this.calculateDistance(busLocation, stopLocation);
        const avgSpeed = bus.speed > 0 ? bus.speed : 25; // Default 25 km/h
        
        // Simple time calculation with traffic factor
        const baseTime = (distance / 1000) / avgSpeed * 60; // minutes
        const trafficFactor = this.getTrafficFactor();
        const etaMinutes = Math.round(baseTime * trafficFactor);
        
        const currentTime = new Date();
        const arrivalTime = new Date(currentTime.getTime() + etaMinutes * 60000);
        
        return {
            bus_id: bus.id,
            stop_id: stop.id,
            predicted_arrival: arrivalTime,
            confidence: 0.75, // Lower confidence for simple prediction
            delay_minutes: etaMinutes,
            method: 'Simple'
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

    getTrafficFactor() {
        const currentHour = new Date().getHours();
        
        // Peak hours have higher traffic
        if ((currentHour >= 7 && currentHour <= 10) || 
            (currentHour >= 17 && currentHour <= 20)) {
            return 1.5; // 50% longer during peak hours
        } else if (currentHour >= 22 || currentHour <= 6) {
            return 0.8; // 20% faster during off-peak hours
        }
        
        return 1.0; // Normal traffic
    }

    async getHistoricalData(routeId, stopId) {
        try {
            const snapshot = await this.db.collection('analytics')
                .where('route_id', '==', routeId)
                .where('stop_id', '==', stopId)
                .orderBy('date', 'desc')
                .limit(7)
                .get();
            
            let totalDelay = 0;
            let count = 0;
            
            snapshot.forEach(doc => {
                const data = doc.data();
                if (data.delays && data.delays.length > 0) {
                    totalDelay += data.delays.reduce((sum, delay) => sum + delay, 0);
                    count += data.delays.length;
                }
            });
            
            return {
                avgDelay: count > 0 ? totalDelay / count : 0,
                trafficFactor: 1.0
            };
        } catch (error) {
            console.error('Error fetching historical data:', error);
            return { avgDelay: 0, trafficFactor: 1.0 };
        }
    }

    async getWeatherFactor() {
        // Simplified weather factor (in production, use weather API)
        return 1.0;
    }

    async getEventsFactor() {
        // Simplified events factor (in production, use events API)
        return 1.0;
    }

    calculateConfidence(features) {
        // Simple confidence calculation based on data availability
        const dataQuality = features.reduce((sum, feature) => 
            sum + (isNaN(feature) ? 0 : 1), 0) / features.length;
        
        return Math.max(0.5, dataQuality * 0.95);
    }

    async getActiveBuses() {
        const snapshot = await this.db.collection('buses')
            .where('status', '==', 'active')
            .get();
        
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    }

    async getNearbyStops() {
        // Get stops within reasonable distance of user location
        if (!busTracker.userLocation) return [];
        
        const snapshot = await this.db.collection('stops').get();
        const stops = [];
        
        snapshot.forEach(doc => {
            const stop = { id: doc.id, ...doc.data() };
            const distance = this.calculateDistance(
                busTracker.userLocation,
                { lat: stop.location.latitude, lng: stop.location.longitude }
            );
            
            if (distance <= 5000) { // 5km radius
                stops.push(stop);
            }
        });
        
        return stops;
    }

    async savePrediction(prediction) {
        try {
            await this.db.collection('predictions').add({
                ...prediction,
                created_at: firebase.firestore.FieldValue.serverTimestamp()
            });
        } catch (error) {
            console.error('Error saving prediction:', error);
        }
    }

    updatePredictionDisplay(snapshot) {
        const etaList = document.getElementById('etaPredictions');
        
        if (snapshot.empty) {
            etaList.innerHTML = '<p style="text-align: center; color: #666;">No predictions available</p>';
            return;
        }
        
        const predictions = [];
        snapshot.forEach(doc => {
            predictions.push({ id: doc.id, ...doc.data() });
        });
        
        etaList.innerHTML = predictions.map(prediction => {
            const arrivalTime = prediction.predicted_arrival.toDate();
            const now = new Date();
            const minutesUntil = Math.round((arrivalTime - now) / 60000);
            const confidence = Math.round(prediction.confidence * 100);
            
            return `
                <div class="eta-item">
                    <div>
                        <strong>Route ${prediction.bus_id}</strong><br>
                        <small>Stop: ${prediction.stop_id}</small>
                    </div>
                    <div class="eta-time">
                        ${minutesUntil > 0 ? `${minutesUntil} min` : 'Arriving now'}
                        <small style="display: block; font-weight: normal;">${confidence}% confident</small>
                    </div>
                </div>
            `;
        }).join('');
    }
}

// Global variable for ETA predictions
let etaPredictions = null;

// Global function to start ETA predictions
function startETAPredictions() {
    try {
        etaPredictions = new ETAPredictions();
        etaPredictions.startETAPredictions();
    } catch (error) {
        console.error('❌ Failed to initialize ETA predictions:', error);
    }
}
