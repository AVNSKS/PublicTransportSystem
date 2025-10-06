const admin = require('firebase-admin');

const db = admin.firestore();

class TrafficAnalysisService {
    constructor() {
        this.trafficData = new Map();
        this.historicalPatterns = new Map();
        this.analysisCache = new Map();
    }

    // Analyze real-time traffic conditions
    async analyzeRealTimeTraffic() {
        try {
            const activeBuses = await this.getActiveBuses();
            const trafficConditions = new Map();

            for (const bus of activeBuses) {
                const busLocation = {
                    lat: bus.location.latitude,
                    lng: bus.location.longitude
                };

                // Analyze traffic for this bus location
                const localTraffic = await this.analyzeLocationTraffic(busLocation, bus);
                
                const locationKey = `${Math.round(busLocation.lat * 1000)}_${Math.round(busLocation.lng * 1000)}`;
                
                if (!trafficConditions.has(locationKey)) {
                    trafficConditions.set(locationKey, {
                        location: busLocation,
                        congestion_level: 0,
                        average_speed: 0,
                        incident_count: 0,
                        bus_count: 0,
                        total_speed: 0
                    });
                }

                const condition = trafficConditions.get(locationKey);
                condition.bus_count++;
                condition.total_speed += bus.speed || 0;
                condition.congestion_level = Math.max(condition.congestion_level, localTraffic.congestion_level);
                condition.incident_count += localTraffic.incident_count;
            }

            // Calculate averages and store results
            const processedConditions = [];
            trafficConditions.forEach((condition, locationKey) => {
                condition.average_speed = condition.bus_count > 0 ? 
                    condition.total_speed / condition.bus_count : 0;
                
                delete condition.total_speed;
                processedConditions.push({
                    location_key: locationKey,
                    ...condition,
                    timestamp: new Date(),
                    analysis_type: 'real_time'
                });
            });

            // Store traffic analysis results
            await this.storeTrafficAnalysis(processedConditions);
            
            return processedConditions;

        } catch (error) {
            console.error('Error analyzing real-time traffic:', error);
            throw error;
        }
    }

    // Analyze traffic for a specific location
    async analyzeLocationTraffic(location, bus) {
        try {
            const cacheKey = `${location.lat}_${location.lng}_${Math.floor(Date.now() / 300000)}`; // 5-minute cache
            
            if (this.analysisCache.has(cacheKey)) {
                return this.analysisCache.get(cacheKey);
            }

            // Get nearby buses for traffic density analysis
            const nearbyBuses = await this.getNearbyBuses(location, 1000); // 1km radius

            // Calculate congestion metrics
            const congestionLevel = this.calculateCongestionLevel(nearbyBuses, location);
            const averageSpeed = this.calculateAreaAverageSpeed(nearbyBuses);
            const speedVariance = this.calculateSpeedVariance(nearbyBuses);
            
            // Detect potential incidents
            const incidentCount = this.detectIncidents(nearbyBuses, averageSpeed);

            // Historical comparison
            const historicalComparison = await this.compareWithHistorical(location);

            const analysis = {
                congestion_level: congestionLevel,
                average_speed: averageSpeed,
                speed_variance: speedVariance,
                incident_count: incidentCount,
                bus_density: nearbyBuses.length,
                historical_comparison: historicalComparison,
                traffic_flow_index: this.calculateTrafficFlowIndex(congestionLevel, averageSpeed, speedVariance)
            };

            this.analysisCache.set(cacheKey, analysis);
            
            // Cache expires in 5 minutes
            setTimeout(() => {
                this.analysisCache.delete(cacheKey);
            }, 5 * 60 * 1000);

            return analysis;

        } catch (error) {
            console.error('Error analyzing location traffic:', error);
            return {
                congestion_level: 0.5,
                average_speed: 25,
                speed_variance: 0,
                incident_count: 0,
                bus_density: 0,
                traffic_flow_index: 0.5
            };
        }
    }

    // Calculate congestion level (0-1 scale)
    calculateCongestionLevel(buses, centerLocation) {
        if (buses.length === 0) return 0;

        let totalCongestion = 0;
        let validBuses = 0;

        buses.forEach(bus => {
            const speed = bus.speed || 0;
            const expectedSpeed = this.getExpectedSpeedForLocation(centerLocation);
            
            // Congestion based on speed reduction
            const speedReduction = Math.max(0, (expectedSpeed - speed) / expectedSpeed);
            totalCongestion += speedReduction;
            validBuses++;

            // Add density factor
            const distance = this.calculateDistance(
                centerLocation.lat, centerLocation.lng,
                bus.location.latitude, bus.location.longitude
            );
            
            if (distance < 500) { // Close buses increase congestion
                totalCongestion += 0.1;
            }
        });

        const baseCongestion = validBuses > 0 ? totalCongestion / validBuses : 0;
        
        // Density factor (more buses = higher congestion)
        const densityFactor = Math.min(0.3, buses.length * 0.05);
        
        return Math.min(1.0, baseCongestion + densityFactor);
    }

    // Calculate average speed in an area
    calculateAreaAverageSpeed(buses) {
        if (buses.length === 0) return 0;

        const validSpeeds = buses
            .map(bus => bus.speed || 0)
            .filter(speed => speed > 0 && speed < 100); // Filter out invalid speeds

        if (validSpeeds.length === 0) return 0;

        return validSpeeds.reduce((sum, speed) => sum + speed, 0) / validSpeeds.length;
    }

    // Calculate speed variance to detect traffic irregularities
    calculateSpeedVariance(buses) {
        if (buses.length < 2) return 0;

        const speeds = buses.map(bus => bus.speed || 0).filter(speed => speed > 0);
        if (speeds.length < 2) return 0;

        const mean = speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
        const variance = speeds.reduce((sum, speed) => sum + Math.pow(speed - mean, 2), 0) / speeds.length;
        
        return Math.sqrt(variance);
    }

    // Detect potential traffic incidents
    detectIncidents(buses, averageSpeed) {
        let incidentCount = 0;

        // Incident indicators:
        // 1. Buses with very low speeds
        const slowBuses = buses.filter(bus => (bus.speed || 0) < averageSpeed * 0.3).length;
        if (slowBuses > buses.length * 0.4) { // More than 40% of buses are very slow
            incidentCount++;
        }

        // 2. High speed variance (stop-and-go traffic)
        const speedVariance = this.calculateSpeedVariance(buses);
        if (speedVariance > 15) { // High variance threshold
            incidentCount++;
        }

        // 3. Buses stopped for extended periods
        const stoppedBuses = buses.filter(bus => (bus.speed || 0) < 2).length;
        if (stoppedBuses > Math.max(2, buses.length * 0.2)) {
            incidentCount++;
        }

        return incidentCount;
    }

    // Calculate traffic flow index (composite metric)
    calculateTrafficFlowIndex(congestionLevel, averageSpeed, speedVariance) {
        // Normalize components (0-1 scale, higher is better)
        const speedIndex = Math.min(1.0, averageSpeed / 50); // Normalize to 50 km/h
        const congestionIndex = 1 - congestionLevel; // Invert congestion (lower is better)
        const varianceIndex = Math.max(0, 1 - speedVariance / 20); // Normalize variance

        // Weighted average
        return (speedIndex * 0.4 + congestionIndex * 0.4 + varianceIndex * 0.2);
    }

    // Predict traffic conditions for route planning
    async predictTrafficConditions(route, timeOffset = 0) {
        try {
            const predictions = [];
            const targetTime = new Date(Date.now() + timeOffset);

            for (let i = 0; i < route.length - 1; i++) {
                const segment = {
                    from: route[i],
                    to: route[i + 1]
                };

                const prediction = await this.predictSegmentTraffic(segment, targetTime);
                predictions.push(prediction);
            }

            return {
                route_predictions: predictions,
                overall_conditions: this.calculateOverallConditions(predictions),
                prediction_confidence: this.calculatePredictionConfidence(predictions),
                estimated_delay: this.calculateEstimatedDelay(predictions)
            };

        } catch (error) {
            console.error('Error predicting traffic conditions:', error);
            return null;
        }
    }

    // Predict traffic for a specific route segment
    async predictSegmentTraffic(segment, targetTime) {
        try {
            const hour = targetTime.getHours();
            const dayOfWeek = targetTime.getDay();
            
            // Get historical patterns for this time
            const historicalData = await this.getHistoricalTrafficPattern(segment, hour, dayOfWeek);
            
            // Get current conditions
            const currentConditions = await this.analyzeLocationTraffic(segment.from);
            
            // Combine historical and current data for prediction
            const prediction = {
                segment: segment,
                predicted_congestion: this.interpolateCongestion(historicalData, currentConditions),
                predicted_speed: this.interpolateSpeed(historicalData, currentConditions),
                predicted_delay: 0,
                confidence: this.calculateSegmentConfidence(historicalData, currentConditions)
            };

            // Calculate predicted delay
            const normalTravelTime = this.calculateNormalTravelTime(segment);
            const predictedTravelTime = this.calculatePredictedTravelTime(segment, prediction.predicted_speed);
            prediction.predicted_delay = Math.max(0, predictedTravelTime - normalTravelTime);

            return prediction;

        } catch (error) {
            console.error('Error predicting segment traffic:', error);
            return {
                segment: segment,
                predicted_congestion: 0.5,
                predicted_speed: 25,
                predicted_delay: 0,
                confidence: 0.5
            };
        }
    }

    // Analyze traffic patterns over time
    async analyzeTrafficPatterns() {
        try {
            const patterns = {
                hourly_patterns: await this.analyzeHourlyPatterns(),
                daily_patterns: await this.analyzeDailyPatterns(),
                weekly_patterns: await this.analyzeWeeklyPatterns(),
                seasonal_patterns: await this.analyzeSeasonalPatterns()
            };

            // Store patterns for future predictions
            await this.storeTrafficPatterns(patterns);

            return patterns;

        } catch (error) {
            console.error('Error analyzing traffic patterns:', error);
            throw error;
        }
    }

    // Analyze hourly traffic patterns
    async analyzeHourlyPatterns() {
        try {
            const hourlyData = new Array(24).fill(null).map(() => ({
                average_speed: 0,
                average_congestion: 0,
                incident_rate: 0,
                sample_count: 0
            }));

            // Get traffic data from last 30 days
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - 30);

            const trafficSnapshot = await db.collection('traffic_analysis')
                .where('timestamp', '>=', cutoffDate)
                .get();

            trafficSnapshot.forEach(doc => {
                const data = doc.data();
                const hour = data.timestamp.toDate().getHours();
                
                hourlyData[hour].average_speed += data.average_speed || 0;
                hourlyData[hour].average_congestion += data.congestion_level || 0;
                hourlyData[hour].incident_rate += data.incident_count || 0;
                hourlyData[hour].sample_count++;
            });

            // Calculate averages
            hourlyData.forEach((hourData, hour) => {
                if (hourData.sample_count > 0) {
                    hourData.average_speed /= hourData.sample_count;
                    hourData.average_congestion /= hourData.sample_count;
                    hourData.incident_rate /= hourData.sample_count;
                }
            });

            return hourlyData;

        } catch (error) {
            console.error('Error analyzing hourly patterns:', error);
            return [];
        }
    }

    // Analyze daily traffic patterns
    async analyzeDailyPatterns() {
        try {
            const dailyData = new Array(7).fill(null).map(() => ({
                average_speed: 0,
                average_congestion: 0,
                peak_hours: [],
                sample_count: 0
            }));

            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - 30);

            const trafficSnapshot = await db.collection('traffic_analysis')
                .where('timestamp', '>=', cutoffDate)
                .get();

            const dailyHourlyData = new Array(7).fill(null).map(() => new Array(24).fill(0));
            const dailyHourlyCounts = new Array(7).fill(null).map(() => new Array(24).fill(0));

            trafficSnapshot.forEach(doc => {
                const data = doc.data();
                const date = data.timestamp.toDate();
                const dayOfWeek = date.getDay();
                const hour = date.getHours();
                
                dailyData[dayOfWeek].average_speed += data.average_speed || 0;
                dailyData[dayOfWeek].average_congestion += data.congestion_level || 0;
                dailyData[dayOfWeek].sample_count++;

                dailyHourlyData[dayOfWeek][hour] += data.congestion_level || 0;
                dailyHourlyCounts[dayOfWeek][hour]++;
            });

            // Calculate averages and identify peak hours
            dailyData.forEach((dayData, dayIndex) => {
                if (dayData.sample_count > 0) {
                    dayData.average_speed /= dayData.sample_count;
                    dayData.average_congestion /= dayData.sample_count;
                }

                // Find peak hours
                const hourlyAvg = dailyHourlyData[dayIndex].map((sum, hour) => 
                    dailyHourlyCounts[dayIndex][hour] > 0 ? sum / dailyHourlyCounts[dayIndex][hour] : 0
                );

                const maxCongestion = Math.max(...hourlyAvg);
                const threshold = maxCongestion * 0.8;

                dayData.peak_hours = hourlyAvg
                    .map((congestion, hour) => ({ hour, congestion }))
                    .filter(h => h.congestion >= threshold)
                    .map(h => h.hour);
            });

            return dailyData;

        } catch (error) {
            console.error('Error analyzing daily patterns:', error);
            return [];
        }
    }

    // Analyze weekly patterns
    async analyzeWeeklyPatterns() {
        try {
            const weeklyData = {
                weekday_average: { speed: 0, congestion: 0, count: 0 },
                weekend_average: { speed: 0, congestion: 0, count: 0 },
                pattern_consistency: 0
            };

            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - 30);

            const trafficSnapshot = await db.collection('traffic_analysis')
                .where('timestamp', '>=', cutoffDate)
                .get();

            trafficSnapshot.forEach(doc => {
                const data = doc.data();
                const dayOfWeek = data.timestamp.toDate().getDay();
                
                const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
                const target = isWeekend ? weeklyData.weekend_average : weeklyData.weekday_average;
                
                target.speed += data.average_speed || 0;
                target.congestion += data.congestion_level || 0;
                target.count++;
            });

            // Calculate averages
            if (weeklyData.weekday_average.count > 0) {
                weeklyData.weekday_average.speed /= weeklyData.weekday_average.count;
                weeklyData.weekday_average.congestion /= weeklyData.weekday_average.count;
            }

            if (weeklyData.weekend_average.count > 0) {
                weeklyData.weekend_average.speed /= weeklyData.weekend_average.count;
                weeklyData.weekend_average.congestion /= weeklyData.weekend_average.count;
            }

            // Calculate pattern consistency
            const speedDiff = Math.abs(weeklyData.weekday_average.speed - weeklyData.weekend_average.speed);
            const congestionDiff = Math.abs(weeklyData.weekday_average.congestion - weeklyData.weekend_average.congestion);
            weeklyData.pattern_consistency = 1 - ((speedDiff / 50) + congestionDiff) / 2;

            return weeklyData;

        } catch (error) {
            console.error('Error analyzing weekly patterns:', error);
            return {};
        }
    }

    // Analyze seasonal patterns (simplified)
    async analyzeSeasonalPatterns() {
        try {
            const seasonalData = {
                monthly_trends: new Array(12).fill(null).map(() => ({
                    average_speed: 0,
                    average_congestion: 0,
                    sample_count: 0
                })),
                weather_impact: await this.analyzeWeatherImpact()
            };

            const cutoffDate = new Date();
            cutoffDate.setFullYear(cutoffDate.getFullYear() - 1);

            const trafficSnapshot = await db.collection('traffic_analysis')
                .where('timestamp', '>=', cutoffDate)
                .get();

            trafficSnapshot.forEach(doc => {
                const data = doc.data();
                const month = data.timestamp.toDate().getMonth();
                
                seasonalData.monthly_trends[month].average_speed += data.average_speed || 0;
                seasonalData.monthly_trends[month].average_congestion += data.congestion_level || 0;
                seasonalData.monthly_trends[month].sample_count++;
            });

            // Calculate monthly averages
            seasonalData.monthly_trends.forEach(monthData => {
                if (monthData.sample_count > 0) {
                    monthData.average_speed /= monthData.sample_count;
                    monthData.average_congestion /= monthData.sample_count;
                }
            });

            return seasonalData;

        } catch (error) {
            console.error('Error analyzing seasonal patterns:', error);
            return {};
        }
    }

    // Helper methods
    async getActiveBuses() {
        try {
            const snapshot = await db.collection('buses')
                .where('status', '==', 'active')
                .get();
            
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting active buses:', error);
            return [];
        }
    }

    async getNearbyBuses(location, radiusMeters) {
        try {
            const buses = await this.getActiveBuses();
            return buses.filter(bus => {
                const distance = this.calculateDistance(
                    location.lat, location.lng,
                    bus.location.latitude, bus.location.longitude
                );
                return distance <= radiusMeters;
            });
        } catch (error) {
            console.error('Error getting nearby buses:', error);
            return [];
        }
    }

    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371e3; // Earth's radius in meters
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lon2 - lon1) * Math.PI / 180;

        const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
                  Math.cos(φ1) * Math.cos(φ2) *
                  Math.sin(Δλ/2) * Math.sin(Δλ/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

        return R * c;
    }

    getExpectedSpeedForLocation(location) {
        // Simplified expected speed calculation
        // In reality, this would consider road types, speed limits, etc.
        return 35; // Default 35 km/h for city roads
    }

    async storeTrafficAnalysis(analysisResults) {
        try {
            const batch = db.batch();
            
            analysisResults.forEach(result => {
                const docRef = db.collection('traffic_analysis').doc();
                batch.set(docRef, {
                    ...result,
                    created_at: admin.firestore.FieldValue.serverTimestamp()
                });
            });

            await batch.commit();
            console.log(`Stored ${analysisResults.length} traffic analysis results`);

        } catch (error) {
            console.error('Error storing traffic analysis:', error);
        }
    }

    async storeTrafficPatterns(patterns) {
        try {
            await db.collection('traffic_patterns').doc('current').set({
                ...patterns,
                last_updated: admin.firestore.FieldValue.serverTimestamp()
            });

            console.log('Traffic patterns stored successfully');

        } catch (error) {
            console.error('Error storing traffic patterns:', error);
        }
    }

    // Weather impact analysis (simplified)
    async analyzeWeatherImpact() {
        // Simplified weather impact analysis
        // In production, this would integrate with weather APIs
        return {
            rain_impact: 0.2, // 20% speed reduction in rain
            snow_impact: 0.4, // 40% speed reduction in snow
            fog_impact: 0.3,  // 30% speed reduction in fog
            wind_impact: 0.1  // 10% speed reduction in high winds
        };
    }

    // Clean up old traffic data
    async cleanupOldTrafficData(daysToKeep = 30) {
        try {
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

            const oldDataSnapshot = await db.collection('traffic_analysis')
                .where('timestamp', '<', cutoffDate)
                .limit(1000)
                .get();

            if (!oldDataSnapshot.empty) {
                const batch = db.batch();
                oldDataSnapshot.docs.forEach(doc => {
                    batch.delete(doc.ref);
                });
                await batch.commit();

                console.log(`Cleaned up ${oldDataSnapshot.size} old traffic records`);
            }

        } catch (error) {
            console.error('Error cleaning up traffic data:', error);
        }
    }
}

module.exports = new TrafficAnalysisService();
