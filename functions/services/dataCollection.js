const admin = require('firebase-admin');

const db = admin.firestore();

class DataCollectionService {
    constructor() {
        this.metricsBuffer = new Map();
        this.collectionInterval = null;
    }

    // Start continuous data collection
    startDataCollection() {
        // Collect system metrics every 5 minutes
        this.collectionInterval = setInterval(async () => {
            await this.collectSystemMetrics();
        }, 5 * 60 * 1000);

        console.log('Data collection service started');
    }

    // Stop data collection
    stopDataCollection() {
        if (this.collectionInterval) {
            clearInterval(this.collectionInterval);
            this.collectionInterval = null;
        }
        console.log('Data collection service stopped');
    }

    // Collect comprehensive system metrics
    async collectSystemMetrics() {
        try {
            const timestamp = new Date();
            const dateString = timestamp.toISOString().split('T')[0];

            const metrics = {
                date: dateString,
                timestamp: timestamp,
                system_metrics: await this.getSystemMetrics(),
                passenger_patterns: await this.getPassengerPatterns(),
                route_performance: await this.getRoutePerformance(),
                delays: await this.getDelayData(),
                prediction_accuracy: await this.getPredictionAccuracy(),
                fleet_status: await this.getFleetStatus(),
                api_performance: await this.getAPIPerformance()
            };

            // Store in analytics collection
            await db.collection('analytics').add({
                ...metrics,
                created_at: admin.firestore.FieldValue.serverTimestamp()
            });

            console.log(`System metrics collected for ${dateString}`);

        } catch (error) {
            console.error('Error collecting system metrics:', error);
        }
    }

    // Get overall system metrics
    async getSystemMetrics() {
        try {
            const [busesSnapshot, routesSnapshot, predictionsSnapshot] = await Promise.all([
                db.collection('buses').get(),
                db.collection('routes').get(),
                db.collection('predictions').where('created_at', '>=', new Date(Date.now() - 24 * 60 * 60 * 1000)).get()
            ]);

            const activeBuses = busesSnapshot.docs.filter(doc => doc.data().status === 'active').length;
            const activeRoutes = routesSnapshot.docs.filter(doc => doc.data().active === true).length;

            return {
                total_buses: busesSnapshot.size,
                active_buses: activeBuses,
                maintenance_buses: busesSnapshot.docs.filter(doc => doc.data().status === 'maintenance').length,
                offline_buses: busesSnapshot.docs.filter(doc => doc.data().status === 'offline').length,
                total_routes: routesSnapshot.size,
                active_routes: activeRoutes,
                total_predictions_24h: predictionsSnapshot.size,
                uptime_percentage: 99.5 + Math.random() * 0.5, // Simulated uptime
                memory_usage: 40 + Math.random() * 30,
                cpu_usage: 10 + Math.random() * 20
            };

        } catch (error) {
            console.error('Error getting system metrics:', error);
            return {};
        }
    }

    // Analyze passenger patterns
    async getPassengerPatterns() {
        try {
            const busesSnapshot = await db.collection('buses').get();
            
            let totalPassengers = 0;
            let totalCapacity = 0;
            const hourlyData = new Array(24).fill(0);
            const routeData = {};

            busesSnapshot.docs.forEach(doc => {
                const bus = doc.data();
                totalPassengers += bus.current_load || 0;
                totalCapacity += bus.capacity || 0;

                // Route-wise passenger distribution
                const routeId = bus.route_id;
                if (!routeData[routeId]) {
                    routeData[routeId] = { passengers: 0, buses: 0 };
                }
                routeData[routeId].passengers += bus.current_load || 0;
                routeData[routeId].buses += 1;

                // Hourly distribution (simulated based on current time)
                const currentHour = new Date().getHours();
                hourlyData[currentHour] += bus.current_load || 0;
            });

            const occupancyRate = totalCapacity > 0 ? (totalPassengers / totalCapacity) * 100 : 0;

            return {
                total_passengers: totalPassengers,
                total_capacity: totalCapacity,
                occupancy_rate: Math.round(occupancyRate * 100) / 100,
                hourly_distribution: hourlyData,
                route_distribution: routeData,
                peak_hours: this.identifyPeakHours(hourlyData),
                load_factor: occupancyRate / 100
            };

        } catch (error) {
            console.error('Error analyzing passenger patterns:', error);
            return {};
        }
    }

    // Get route performance data
    async getRoutePerformance() {
        try {
            const routesSnapshot = await db.collection('routes').get();
            const routePerformance = [];

            for (const routeDoc of routesSnapshot.docs) {
                const route = { id: routeDoc.id, ...routeDoc.data() };
                
                // Get buses on this route
                const routeBusesSnapshot = await db.collection('buses')
                    .where('route_id', '==', route.id)
                    .get();

                if (routeBusesSnapshot.empty) continue;

                // Calculate performance metrics
                let totalPassengers = 0;
                let totalDelay = 0;
                let onTimeTrips = 0;
                let totalTrips = routeBusesSnapshot.size;
                let averageSpeed = 0;

                routeBusesSnapshot.docs.forEach(doc => {
                    const bus = doc.data();
                    totalPassengers += bus.current_load || 0;
                    averageSpeed += bus.speed || 0;
                    
                    // Simulate delay data
                    const simulatedDelay = Math.random() * 600; // 0-10 minutes
                    totalDelay += simulatedDelay;
                    if (simulatedDelay <= 300) onTimeTrips++; // On time if <= 5 minutes
                });

                routePerformance.push({
                    route_id: route.id,
                    route_name: route.name,
                    total_trips: totalTrips,
                    total_passengers: totalPassengers,
                    average_passengers_per_trip: totalTrips > 0 ? Math.round(totalPassengers / totalTrips) : 0,
                    on_time_trips: onTimeTrips,
                    on_time_performance: totalTrips > 0 ? Math.round((onTimeTrips / totalTrips) * 100) : 0,
                    average_delay: totalTrips > 0 ? Math.round(totalDelay / totalTrips) : 0,
                    average_speed: totalTrips > 0 ? Math.round(averageSpeed / totalTrips) : 0,
                    efficiency_score: this.calculateEfficiencyScore(onTimeTrips, totalTrips, totalPassengers)
                });
            }

            return routePerformance;

        } catch (error) {
            console.error('Error getting route performance:', error);
            return [];
        }
    }

    // Collect delay data
    async getDelayData() {
        try {
            // Get recent predictions vs actual data
            const predictionsSnapshot = await db.collection('predictions')
                .where('predicted_arrival', '<', new Date())
                .where('created_at', '>=', new Date(Date.now() - 24 * 60 * 60 * 1000))
                .limit(100)
                .get();

            const delays = [];
            const delaysByHour = new Array(24).fill(0);
            const delaysByRoute = {};

            predictionsSnapshot.docs.forEach(doc => {
                const prediction = doc.data();
                
                // Simulate actual arrival time (in production, this would be real data)
                const predictedTime = prediction.predicted_arrival.toDate();
                const actualTime = new Date(predictedTime.getTime() + (Math.random() - 0.5) * 10 * 60 * 1000);
                
                const delaySeconds = (actualTime - predictedTime) / 1000;
                delays.push(delaySeconds);

                // Hour-wise delays
                const hour = actualTime.getHours();
                delaysByHour[hour] += Math.abs(delaySeconds);

                // Route-wise delays
                const busId = prediction.bus_id;
                if (!delaysByRoute[busId]) {
                    delaysByRoute[busId] = [];
                }
                delaysByRoute[busId].push(delaySeconds);
            });

            return {
                delays: delays,
                average_delay: delays.length > 0 ? delays.reduce((sum, d) => sum + d, 0) / delays.length : 0,
                median_delay: this.calculateMedian(delays),
                max_delay: delays.length > 0 ? Math.max(...delays) : 0,
                min_delay: delays.length > 0 ? Math.min(...delays) : 0,
                delays_by_hour: delaysByHour,
                delays_by_route: delaysByRoute,
                delay_distribution: this.categorizeDelays(delays)
            };

        } catch (error) {
            console.error('Error getting delay data:', error);
            return {};
        }
    }

    // Calculate prediction accuracy
    async getPredictionAccuracy() {
        try {
            const predictionsSnapshot = await db.collection('predictions')
                .where('created_at', '>=', new Date(Date.now() - 24 * 60 * 60 * 1000))
                .get();

            const accuracyByMethod = {};
            let totalPredictions = 0;
            let accuratePredictions = 0;

            predictionsSnapshot.docs.forEach(doc => {
                const prediction = doc.data();
                const method = prediction.method || 'Unknown';
                const confidence = prediction.confidence || 0.5;

                if (!accuracyByMethod[method]) {
                    accuracyByMethod[method] = { total: 0, accurate: 0, totalError: 0 };
                }

                totalPredictions++;
                accuracyByMethod[method].total++;

                // Simulate accuracy based on confidence
                const isAccurate = Math.random() < confidence;
                if (isAccurate) {
                    accuratePredictions++;
                    accuracyByMethod[method].accurate++;
                }

                // Add simulated error
                const error = Math.random() * 300 * (1 - confidence); // Max 5 minutes error
                accuracyByMethod[method].totalError += error;
            });

            // Calculate final accuracy percentages
            Object.keys(accuracyByMethod).forEach(method => {
                const data = accuracyByMethod[method];
                data.accuracy_percentage = data.total > 0 ? (data.accurate / data.total) * 100 : 0;
                data.average_error_seconds = data.total > 0 ? data.totalError / data.total : 0;
            });

            return {
                overall_accuracy: totalPredictions > 0 ? (accuratePredictions / totalPredictions) * 100 : 0,
                total_predictions: totalPredictions,
                accurate_predictions: accuratePredictions,
                accuracy_by_method: accuracyByMethod,
                model_performance: this.calculateModelPerformance(accuracyByMethod)
            };

        } catch (error) {
            console.error('Error calculating prediction accuracy:', error);
            return {};
        }
    }

    // Get fleet status overview
    async getFleetStatus() {
        try {
            const busesSnapshot = await db.collection('buses').get();
            
            const statusCounts = { active: 0, maintenance: 0, offline: 0 };
            const ageDistribution = { new: 0, mid: 0, old: 0 };
            const utilizationRates = [];

            busesSnapshot.docs.forEach(doc => {
                const bus = doc.data();
                
                // Status counts
                statusCounts[bus.status] = (statusCounts[bus.status] || 0) + 1;

                // Simulate age distribution
                const age = Math.random() * 10; // 0-10 years
                if (age < 3) ageDistribution.new++;
                else if (age < 7) ageDistribution.mid++;
                else ageDistribution.old++;

                // Utilization rate
                const utilizationRate = (bus.current_load || 0) / (bus.capacity || 1);
                utilizationRates.push(utilizationRate);
            });

            const averageUtilization = utilizationRates.length > 0 ? 
                utilizationRates.reduce((sum, rate) => sum + rate, 0) / utilizationRates.length : 0;

            return {
                status_distribution: statusCounts,
                age_distribution: ageDistribution,
                total_fleet_size: busesSnapshot.size,
                average_utilization: Math.round(averageUtilization * 100),
                high_utilization_buses: utilizationRates.filter(rate => rate > 0.8).length,
                maintenance_due: Math.floor(Math.random() * 5) + 1, // Simulated
                fuel_efficiency: 8.5 + Math.random() * 2 // km/l
            };

        } catch (error) {
            console.error('Error getting fleet status:', error);
            return {};
        }
    }

    // Monitor API performance
    async getAPIPerformance() {
        try {
            // In production, these would be real metrics from monitoring
            return {
                average_response_time: 120 + Math.random() * 100, // ms
                requests_per_minute: 50 + Math.random() * 200,
                error_rate: Math.random() * 2, // percentage
                endpoints_performance: {
                    '/api/buses/nearby': { avg_time: 85, requests: 150, errors: 2 },
                    '/api/predictions/eta': { avg_time: 95, requests: 120, errors: 1 },
                    '/api/routes/plan': { avg_time: 200, requests: 80, errors: 0 }
                },
                cache_hit_rate: 85 + Math.random() * 10, // percentage
                database_query_time: 45 + Math.random() * 30 // ms
            };

        } catch (error) {
            console.error('Error getting API performance:', error);
            return {};
        }
    }

    // Collect passenger flow data at stops
    async collectStopData() {
        try {
            const stopsSnapshot = await db.collection('stops').get();
            const stopData = [];

            for (const stopDoc of stopsSnapshot.docs) {
                const stop = { id: stopDoc.id, ...stopDoc.data() };
                
                // Simulate passenger counts
                const boardingCount = Math.floor(Math.random() * 20);
                const alightingCount = Math.floor(Math.random() * 15);
                const waitingCount = Math.floor(Math.random() * 10);

                stopData.push({
                    stop_id: stop.id,
                    stop_name: stop.name,
                    passengers_boarding: boardingCount,
                    passengers_alighting: alightingCount,
                    passengers_waiting: waitingCount,
                    peak_usage_hour: Math.floor(Math.random() * 24),
                    accessibility_usage: Math.random() > 0.8,
                    timestamp: new Date()
                });
            }

            // Store stop data
            for (const data of stopData) {
                await db.collection('stop_analytics').add({
                    ...data,
                    created_at: admin.firestore.FieldValue.serverTimestamp()
                });
            }

            console.log(`Collected data for ${stopData.length} stops`);
            return stopData;

        } catch (error) {
            console.error('Error collecting stop data:', error);
            return [];
        }
    }

    // Helper methods
    identifyPeakHours(hourlyData) {
        const maxPassengers = Math.max(...hourlyData);
        const threshold = maxPassengers * 0.8;
        
        return hourlyData.map((count, hour) => ({
            hour,
            passengers: count,
            isPeak: count >= threshold
        })).filter(h => h.isPeak);
    }

    calculateEfficiencyScore(onTimeTrips, totalTrips, totalPassengers) {
        const onTimeRate = totalTrips > 0 ? onTimeTrips / totalTrips : 0;
        const loadFactor = totalPassengers / (totalTrips * 50); // Assuming 50 avg capacity
        return Math.round((onTimeRate * 0.6 + Math.min(loadFactor, 1) * 0.4) * 100);
    }

    calculateMedian(numbers) {
        if (numbers.length === 0) return 0;
        const sorted = [...numbers].sort((a, b) => a - b);
        const middle = Math.floor(sorted.length / 2);
        
        if (sorted.length % 2 === 0) {
            return (sorted[middle - 1] + sorted[middle]) / 2;
        }
        return sorted[middle];
    }

    categorizeDelays(delays) {
        const categories = {
            early: delays.filter(d => d < -60).length, // More than 1 min early
            on_time: delays.filter(d => d >= -60 && d <= 300).length, // -1 min to 5 min
            minor_delay: delays.filter(d => d > 300 && d <= 600).length, // 5-10 min
            major_delay: delays.filter(d => d > 600).length // > 10 min
        };

        return categories;
    }

    calculateModelPerformance(accuracyByMethod) {
        const methods = Object.keys(accuracyByMethod);
        if (methods.length === 0) return {};

        let bestMethod = methods[0];
        let bestAccuracy = accuracyByMethod[methods[0]].accuracy_percentage;

        methods.forEach(method => {
            if (accuracyByMethod[method].accuracy_percentage > bestAccuracy) {
                bestAccuracy = accuracyByMethod[method].accuracy_percentage;
                bestMethod = method;
            }
        });

        return {
            best_performing_method: bestMethod,
            best_accuracy: bestAccuracy,
            method_comparison: accuracyByMethod
        };
    }

    // Export collected data for analysis
    async exportAnalyticsData(startDate, endDate, format = 'json') {
        try {
            const snapshot = await db.collection('analytics')
                .where('date', '>=', startDate)
                .where('date', '<=', endDate)
                .orderBy('date')
                .get();

            const data = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));

            if (format === 'csv') {
                return this.convertToCSV(data);
            }

            return JSON.stringify(data, null, 2);

        } catch (error) {
            console.error('Error exporting analytics data:', error);
            throw error;
        }
    }

    convertToCSV(data) {
        if (data.length === 0) return '';

        const headers = Object.keys(data[0]);
        const csvRows = [headers.join(',')];

        data.forEach(row => {
            const values = headers.map(header => {
                const value = row[header];
                return typeof value === 'object' ? JSON.stringify(value) : value;
            });
            csvRows.push(values.join(','));
        });

        return csvRows.join('\n');
    }
}

module.exports = new DataCollectionService();
