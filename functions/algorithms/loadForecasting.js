const admin = require('firebase-admin');

const db = admin.firestore();

class LoadForecastingService {
    constructor() {
        this.models = {
            linearRegression: new LinearRegressionModel(),
            randomForest: new RandomForestModel(),
            knn: new KNearestNeighborsModel()
        };
        this.historicalData = new Map();
        this.forecastCache = new Map();
    }

    // Main load forecasting function
    async forecastPassengerLoad(routeId, timeHorizon = 60) {
        try {
            const features = await this.prepareFeatures(routeId, timeHorizon);
            const forecasts = {};

            // Generate forecasts using multiple models
            for (const [modelName, model] of Object.entries(this.models)) {
                forecasts[modelName] = await model.predict(features);
            }

            // Ensemble the predictions
            const ensembleForecast = this.ensemblePredictions(forecasts);

            // Validate and adjust forecast
            const validatedForecast = this.validateForecast(ensembleForecast, routeId);

            return {
                route_id: routeId,
                time_horizon_minutes: timeHorizon,
                forecasts: forecasts,
                ensemble_forecast: validatedForecast,
                confidence: this.calculateForecastConfidence(forecasts),
                generated_at: new Date(),
                features_used: Object.keys(features)
            };

        } catch (error) {
            console.error('Error forecasting passenger load:', error);
            throw error;
        }
    }

    // Prepare feature set for forecasting
    async prepareFeatures(routeId, timeHorizon) {
        try {
            const currentTime = new Date();
            const targetTime = new Date(currentTime.getTime() + timeHorizon * 60000);

            const features = {
                // Temporal features
                hour_of_day: targetTime.getHours() / 24,
                day_of_week: targetTime.getDay() / 7,
                day_of_month: targetTime.getDate() / 31,
                month: targetTime.getMonth() / 12,
                is_weekend: (targetTime.getDay() === 0 || targetTime.getDay() === 6) ? 1 : 0,
                is_holiday: await this.isHoliday(targetTime) ? 1 : 0,

                // Route-specific features
                route_capacity: await this.getRouteCapacity(routeId),
                route_frequency: await this.getRouteFrequency(routeId),
                route_length: await this.getRouteLength(routeId),
                stop_count: await this.getStopCount(routeId),

                // Historical patterns
                ...await this.getHistoricalFeatures(routeId, targetTime),

                // Weather features
                ...await this.getWeatherFeatures(targetTime),

                // Event features
                ...await this.getEventFeatures(targetTime),

                // Economic indicators
                ...await this.getEconomicFeatures(),

                // Current system state
                ...await this.getCurrentSystemFeatures(routeId)
            };

            return features;

        } catch (error) {
            console.error('Error preparing features:', error);
            return {};
        }
    }

    // Get historical usage patterns
    async getHistoricalFeatures(routeId, targetTime) {
        try {
            const hour = targetTime.getHours();
            const dayOfWeek = targetTime.getDay();

            // Get similar time periods from historical data
            const historicalData = await this.getHistoricalUsage(routeId, hour, dayOfWeek);

            return {
                avg_load_same_hour: historicalData.avgLoad,
                max_load_same_hour: historicalData.maxLoad,
                min_load_same_hour: historicalData.minLoad,
                std_load_same_hour: historicalData.stdLoad,
                trend_last_week: historicalData.weekTrend,
                trend_last_month: historicalData.monthTrend,
                seasonal_factor: historicalData.seasonalFactor,
                growth_rate: historicalData.growthRate
            };

        } catch (error) {
            console.error('Error getting historical features:', error);
            return {};
        }
    }

    // Get weather-related features
    async getWeatherFeatures(targetTime) {
        try {
            // In production, this would call a weather API
            // For now, we'll simulate weather data
            const weather = {
                temperature: 25 + Math.sin(targetTime.getMonth() * Math.PI / 6) * 10,
                precipitation_probability: Math.random() * 0.3,
                wind_speed: 10 + Math.random() * 20,
                visibility: 0.8 + Math.random() * 0.2,
                is_severe_weather: Math.random() < 0.05
            };

            return {
                temperature_normalized: weather.temperature / 40,
                precipitation_prob: weather.precipitation_probability,
                wind_speed_normalized: weather.wind_speed / 50,
                visibility: weather.visibility,
                severe_weather: weather.is_severe_weather ? 1 : 0,
                weather_comfort_index: this.calculateWeatherComfortIndex(weather)
            };

        } catch (error) {
            console.error('Error getting weather features:', error);
            return {
                temperature_normalized: 0.6,
                precipitation_prob: 0.0,
                wind_speed_normalized: 0.2,
                visibility: 1.0,
                severe_weather: 0,
                weather_comfort_index: 0.8
            };
        }
    }

    // Get event-related features
    async getEventFeatures(targetTime) {
        try {
            // Check for events that might affect ridership
            const events = await this.getNearbyEvents(targetTime);

            return {
                major_event_nearby: events.majorEvents > 0 ? 1 : 0,
                event_capacity: events.totalCapacity / 10000, // Normalize to 10k capacity
                sports_event: events.sportsEvents > 0 ? 1 : 0,
                concert_event: events.concertEvents > 0 ? 1 : 0,
                conference_event: events.conferenceEvents > 0 ? 1 : 0,
                event_distance_factor: events.averageDistance / 5000 // Normalize to 5km
            };

        } catch (error) {
            console.error('Error getting event features:', error);
            return {
                major_event_nearby: 0,
                event_capacity: 0,
                sports_event: 0,
                concert_event: 0,
                conference_event: 0,
                event_distance_factor: 1
            };
        }
    }

    // Get current system state features
    async getCurrentSystemFeatures(routeId) {
        try {
            const currentBuses = await this.getCurrentBusesOnRoute(routeId);
            const systemLoad = await this.getCurrentSystemLoad();

            let currentLoad = 0;
            let averageDelay = 0;
            let activebuses = 0;

            currentBuses.forEach(bus => {
                currentLoad += bus.current_load || 0;
                averageDelay += bus.delay || 0;
                if (bus.status === 'active') activeuses++;
            });

            const avgLoad = currentBuses.length > 0 ? currentLoad / currentBuses.length : 0;
            const avgDelay = currentBuses.length > 0 ? averageDelay / currentBuses.length : 0;

            return {
                current_route_load: avgLoad / 50, // Normalize to 50 passengers
                current_system_load: systemLoad.totalLoad / systemLoad.totalCapacity,
                active_buses_on_route: activeBuses,
                average_delay_minutes: avgDelay / 60, // Convert to minutes
                service_disruptions: systemLoad.disruptions,
                peak_hour_factor: this.calculatePeakHourFactor(new Date()),
                system_efficiency: systemLoad.efficiency
            };

        } catch (error) {
            console.error('Error getting current system features:', error);
            return {
                current_route_load: 0.5,
                current_system_load: 0.6,
                active_buses_on_route: 3,
                average_delay_minutes: 2,
                service_disruptions: 0,
                peak_hour_factor: 1,
                system_efficiency: 0.8
            };
        }
    }

    // Ensemble multiple model predictions
    ensemblePredictions(forecasts) {
        const modelWeights = {
            linearRegression: 0.3,
            randomForest: 0.4,
            knn: 0.3
        };

        let weightedSum = 0;
        let totalWeight = 0;

        Object.keys(forecasts).forEach(modelName => {
            const weight = modelWeights[modelName] || 0.33;
            const prediction = forecasts[modelName].prediction || 0;
            
            weightedSum += prediction * weight;
            totalWeight += weight;
        });

        const ensemblePrediction = totalWeight > 0 ? weightedSum / totalWeight : 0;

        return {
            prediction: Math.max(0, Math.round(ensemblePrediction)),
            individual_predictions: forecasts,
            ensemble_method: 'weighted_average',
            model_weights: modelWeights
        };
    }

    // Validate and adjust forecast based on constraints
    validateForecast(forecast, routeId) {
        const prediction = forecast.prediction;
        
        // Apply business constraints
        const routeCapacity = this.getRouteCapacity(routeId);
        const maxReasonableLoad = routeCapacity * 1.2; // Allow 20% overcapacity
        
        let adjustedPrediction = Math.min(prediction, maxReasonableLoad);
        adjustedPrediction = Math.max(adjustedPrediction, 0);

        // Apply smoothing for unrealistic jumps
        const currentLoad = this.getCurrentRouteLoad(routeId);
        const maxChange = currentLoad * 0.5; // Max 50% change per hour
        
        if (Math.abs(adjustedPrediction - currentLoad) > maxChange) {
            adjustedPrediction = currentLoad + Math.sign(adjustedPrediction - currentLoad) * maxChange;
        }

        return {
            ...forecast,
            prediction: Math.round(adjustedPrediction),
            original_prediction: prediction,
            adjustments_applied: {
                capacity_constraint: prediction > maxReasonableLoad,
                smoothing_applied: Math.abs(prediction - currentLoad) > maxChange
            }
        };
    }

    // Calculate forecast confidence
    calculateForecastConfidence(forecasts) {
        const predictions = Object.values(forecasts).map(f => f.prediction || 0);
        
        if (predictions.length < 2) return 0.5;

        // Calculate prediction variance
        const mean = predictions.reduce((sum, p) => sum + p, 0) / predictions.length;
        const variance = predictions.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / predictions.length;
        const standardDeviation = Math.sqrt(variance);

        // Lower variance = higher confidence
        const varianceConfidence = Math.max(0, 1 - (standardDeviation / mean));

        // Model-specific confidence
        const modelConfidences = Object.values(forecasts).map(f => f.confidence || 0.5);
        const avgModelConfidence = modelConfidences.reduce((sum, c) => sum + c, 0) / modelConfidences.length;

        // Combined confidence
        return (varianceConfidence * 0.4 + avgModelConfidence * 0.6);
    }

    // Generate load forecasts for multiple time horizons
    async generateMultiHorizonForecast(routeId, horizons = [15, 30, 60, 120]) {
        try {
            const forecasts = {};

            for (const horizon of horizons) {
                forecasts[`${horizon}min`] = await this.forecastPassengerLoad(routeId, horizon);
            }

            return {
                route_id: routeId,
                multi_horizon_forecasts: forecasts,
                generated_at: new Date(),
                forecast_summary: this.summarizeMultiHorizonForecast(forecasts)
            };

        } catch (error) {
            console.error('Error generating multi-horizon forecast:', error);
            throw error;
        }
    }

    // Helper methods
    async getHistoricalUsage(routeId, hour, dayOfWeek) {
        try {
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - 30); // Last 30 days

            const snapshot = await db.collection('passenger_analytics')
                .where('route_id', '==', routeId)
                .where('hour', '==', hour)
                .where('day_of_week', '==', dayOfWeek)
                .where('date', '>=', cutoffDate.toISOString().split('T')[0])
                .get();

            const loads = [];
            snapshot.forEach(doc => {
                const data = doc.data();
                loads.push(data.passenger_count || 0);
            });

            if (loads.length === 0) {
                return {
                    avgLoad: 0,
                    maxLoad: 0,
                    minLoad: 0,
                    stdLoad: 0,
                    weekTrend: 0,
                    monthTrend: 0,
                    seasonalFactor: 1,
                    growthRate: 0
                };
            }

            const avgLoad = loads.reduce((sum, load) => sum + load, 0) / loads.length;
            const maxLoad = Math.max(...loads);
            const minLoad = Math.min(...loads);
            
            const variance = loads.reduce((sum, load) => sum + Math.pow(load - avgLoad, 2), 0) / loads.length;
            const stdLoad = Math.sqrt(variance);

            return {
                avgLoad,
                maxLoad,
                minLoad,
                stdLoad,
                weekTrend: this.calculateTrend(loads.slice(-7)),
                monthTrend: this.calculateTrend(loads),
                seasonalFactor: this.calculateSeasonalFactor(new Date()),
                growthRate: this.calculateGrowthRate(loads)
            };

        } catch (error) {
            console.error('Error getting historical usage:', error);
            return {
                avgLoad: 25,
                maxLoad: 50,
                minLoad: 5,
                stdLoad: 10,
                weekTrend: 0,
                monthTrend: 0.05,
                seasonalFactor: 1,
                growthRate: 0.02
            };
        }
    }

    calculateTrend(values) {
        if (values.length < 2) return 0;
        
        const n = values.length;
        const sumX = (n * (n - 1)) / 2;
        const sumY = values.reduce((sum, val) => sum + val, 0);
        const sumXY = values.reduce((sum, val, index) => sum + val * index, 0);
        const sumXX = (n * (n - 1) * (2 * n - 1)) / 6;
        
        return (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
    }

    calculateSeasonalFactor(date) {
        const month = date.getMonth();
        
        // Seasonal factors (simplified)
        const seasonalFactors = [0.9, 0.85, 1.0, 1.1, 1.15, 1.2, 1.1, 1.0, 1.05, 1.1, 0.95, 0.8];
        return seasonalFactors[month];
    }

    calculateGrowthRate(values) {
        if (values.length < 7) return 0;
        
        const firstWeek = values.slice(0, 7);
        const lastWeek = values.slice(-7);
        
        const firstAvg = firstWeek.reduce((sum, val) => sum + val, 0) / firstWeek.length;
        const lastAvg = lastWeek.reduce((sum, val) => sum + val, 0) / lastWeek.length;
        
        return firstAvg > 0 ? (lastAvg - firstAvg) / firstAvg : 0;
    }

    async isHoliday(date) {
        // Simplified holiday detection
        const holidays = [
            '01-01', '01-26', '08-15', '10-02', // Major Indian holidays
            '12-25' // Christmas
        ];
        
        const dateString = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        return holidays.includes(dateString);
    }

    calculateWeatherComfortIndex(weather) {
        let comfort = 1.0;
        
        // Temperature comfort (optimal range: 20-25°C)
        if (weather.temperature < 15 || weather.temperature > 35) {
            comfort -= 0.3;
        } else if (weather.temperature < 20 || weather.temperature > 30) {
            comfort -= 0.1;
        }
        
        // Precipitation impact
        comfort -= weather.precipitation_probability * 0.4;
        
        // Wind impact
        if (weather.wind_speed > 30) {
            comfort -= 0.2;
        }
        
        // Visibility impact
        comfort *= weather.visibility;
        
        return Math.max(0, Math.min(1, comfort));
    }

    calculatePeakHourFactor(time) {
        const hour = time.getHours();
        
        if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
            return 1.5; // Peak hours
        } else if ((hour >= 10 && hour <= 16) || (hour >= 20 && hour <= 22)) {
            return 1.2; // Moderate hours
        } else {
            return 0.8; // Off-peak hours
        }
    }
}

// Simple Linear Regression Model
class LinearRegressionModel {
    constructor() {
        this.weights = null;
        this.bias = 0;
    }

    async predict(features) {
        try {
            // Simplified linear regression prediction
            if (!this.weights) {
                await this.train(features);
            }

            const featureValues = Object.values(features);
            let prediction = this.bias;
            
            featureValues.forEach((value, index) => {
                if (this.weights[index] !== undefined) {
                    prediction += value * this.weights[index];
                }
            });

            return {
                prediction: Math.max(0, prediction),
                confidence: 0.7,
                model: 'linear_regression'
            };

        } catch (error) {
            console.error('Linear regression prediction error:', error);
            return { prediction: 25, confidence: 0.5, model: 'linear_regression' };
        }
    }

    async train(features) {
        // Simplified weight initialization
        const featureCount = Object.keys(features).length;
        this.weights = new Array(featureCount).fill(0).map(() => Math.random() * 2 - 1);
        this.bias = Math.random() * 10;
    }
}

// Simple Random Forest Model (simplified)
class RandomForestModel {
    constructor() {
        this.trees = [];
        this.treeCount = 5;
    }

    async predict(features) {
        try {
            if (this.trees.length === 0) {
                await this.train(features);
            }

            const predictions = this.trees.map(tree => tree.predict(features));
            const avgPrediction = predictions.reduce((sum, pred) => sum + pred, 0) / predictions.length;

            return {
                prediction: Math.max(0, avgPrediction),
                confidence: 0.8,
                model: 'random_forest',
                tree_predictions: predictions
            };

        } catch (error) {
            console.error('Random forest prediction error:', error);
            return { prediction: 30, confidence: 0.6, model: 'random_forest' };
        }
    }

    async train(features) {
        // Simplified tree initialization
        for (let i = 0; i < this.treeCount; i++) {
            this.trees.push({
                predict: (features) => {
                    // Simplified tree prediction
                    const values = Object.values(features);
                    return values.reduce((sum, val) => sum + val * (Math.random() * 20 + 10), 0) / values.length;
                }
            });
        }
    }
}

// Simple K-Nearest Neighbors Model
class KNearestNeighborsModel {
    constructor() {
        this.k = 5;
        this.trainingData = [];
    }

    async predict(features) {
        try {
            if (this.trainingData.length === 0) {
                await this.train(features);
            }

            // Find k nearest neighbors (simplified)
            const distances = this.trainingData.map(data => ({
                load: data.load,
                distance: this.calculateDistance(features, data.features)
            }));

            distances.sort((a, b) => a.distance - b.distance);
            const neighbors = distances.slice(0, this.k);
            
            const prediction = neighbors.reduce((sum, neighbor) => sum + neighbor.load, 0) / neighbors.length;

            return {
                prediction: Math.max(0, prediction),
                confidence: 0.75,
                model: 'knn',
                neighbors_used: neighbors.length
            };

        } catch (error) {
            console.error('KNN prediction error:', error);
            return { prediction: 28, confidence: 0.55, model: 'knn' };
        }
    }

    async train(features) {
        // Generate synthetic training data
        for (let i = 0; i < 100; i++) {
            const syntheticFeatures = {};
            Object.keys(features).forEach(key => {
                syntheticFeatures[key] = Math.random();
            });
            
            const syntheticLoad = Object.values(syntheticFeatures).reduce((sum, val) => sum + val, 0) * 5;
            
            this.trainingData.push({
                features: syntheticFeatures,
                load: syntheticLoad
            });
        }
    }

    calculateDistance(features1, features2) {
        const keys = Object.keys(features1);
        let sumSquaredDiffs = 0;
        
        keys.forEach(key => {
            const diff = (features1[key] || 0) - (features2[key] || 0);
            sumSquaredDiffs += diff * diff;
        });
        
        return Math.sqrt(sumSquaredDiffs);
    }
}

module.exports = new LoadForecastingService();
