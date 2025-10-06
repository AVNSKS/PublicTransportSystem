const admin = require('firebase-admin');
const { geoHash, distanceBetween } = require('geofire-common');

const db = admin.firestore();

class GPSTrackingService {
    constructor() {
        this.trackingIntervals = new Map();
        this.locationHistory = new Map();
    }

    // Check if location has changed significantly
    hasLocationChanged(oldLocation, newLocation, thresholdMeters = 50) {
        if (!oldLocation || !newLocation) return true;

        const distance = this.calculateDistance(
            oldLocation.latitude, oldLocation.longitude,
            newLocation.latitude, newLocation.longitude
        );

        return distance > thresholdMeters;
    }

    // Calculate distance between two points in meters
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

    // Calculate speed between two GPS points
    calculateSpeed(point1, point2) {
        if (!point1 || !point2 || !point1.timestamp || !point2.timestamp) {
            return 0;
        }

        const distance = this.calculateDistance(
            point1.location.latitude, point1.location.longitude,
            point2.location.latitude, point2.location.longitude
        );

        const timeDiff = (point2.timestamp - point1.timestamp) / 1000; // seconds
        
        if (timeDiff <= 0) return 0;
        
        const speedMs = distance / timeDiff; // meters per second
        const speedKmh = speedMs * 3.6; // kilometers per hour
        
        return Math.round(speedKmh * 100) / 100; // Round to 2 decimal places
    }

    // Calculate bearing/heading between two points
    calculateBearing(point1, point2) {
        const φ1 = point1.location.latitude * Math.PI / 180;
        const φ2 = point2.location.latitude * Math.PI / 180;
        const Δλ = (point2.location.longitude - point1.location.longitude) * Math.PI / 180;

        const x = Math.sin(Δλ) * Math.cos(φ2);
        const y = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);

        const θ = Math.atan2(x, y);
        
        return (θ * 180 / Math.PI + 360) % 360; // Convert to degrees [0-360]
    }

    // Process GPS update for a bus
    async processGPSUpdate(busId, gpsData) {
        try {
            const { latitude, longitude, timestamp, accuracy } = gpsData;
            
            // Validate GPS data
            if (!this.isValidGPSCoordinate(latitude, longitude)) {
                throw new Error('Invalid GPS coordinates');
            }

            // Get previous location for speed calculation
            const busDoc = await db.collection('buses').doc(busId).get();
            
            if (!busDoc.exists) {
                throw new Error('Bus not found');
            }

            const busData = busDoc.data();
            const previousLocation = busData.location;
            const previousTimestamp = busData.last_updated?.toDate();

            // Calculate speed if we have previous data
            let speed = 0;
            let heading = busData.heading || 0;
            
            if (previousLocation && previousTimestamp) {
                const currentPoint = {
                    location: { latitude, longitude },
                    timestamp: timestamp || Date.now()
                };
                
                const previousPoint = {
                    location: previousLocation,
                    timestamp: previousTimestamp.getTime()
                };

                speed = this.calculateSpeed(previousPoint, currentPoint);
                heading = this.calculateBearing(previousPoint, currentPoint);
            }

            // Create geohash for efficient location queries
            const hash = geoHash([latitude, longitude]);

            // Update bus location
            const updateData = {
                location: new admin.firestore.GeoPoint(latitude, longitude),
                location_hash: hash,
                speed: Math.max(0, Math.min(120, speed)), // Cap speed at 120 km/h
                heading: heading,
                gps_accuracy: accuracy || 10,
                last_updated: admin.firestore.FieldValue.serverTimestamp()
            };

            await db.collection('buses').doc(busId).update(updateData);

            // Store location history
            await this.storeLocationHistory(busId, {
                latitude,
                longitude,
                speed,
                heading,
                accuracy,
                timestamp: timestamp || Date.now()
            });

            // Check for alerts (speed limits, geofencing, etc.)
            await this.checkLocationAlerts(busId, { latitude, longitude, speed });

            return {
                success: true,
                speed: speed,
                heading: heading,
                message: 'GPS location updated successfully'
            };

        } catch (error) {
            console.error('Error processing GPS update:', error);
            throw error;
        }
    }

    // Validate GPS coordinates
    isValidGPSCoordinate(latitude, longitude) {
        return latitude >= -90 && latitude <= 90 && 
               longitude >= -180 && longitude <= 180 &&
               !isNaN(latitude) && !isNaN(longitude);
    }

    // Store location history for analytics
    async storeLocationHistory(busId, locationData) {
        try {
            const historyDoc = {
                bus_id: busId,
                location: new admin.firestore.GeoPoint(locationData.latitude, locationData.longitude),
                speed: locationData.speed,
                heading: locationData.heading,
                accuracy: locationData.accuracy,
                timestamp: new Date(locationData.timestamp),
                created_at: admin.firestore.FieldValue.serverTimestamp()
            };

            await db.collection('location_history').add(historyDoc);

            // Keep only recent history (last 24 hours)
            const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
            
            const oldHistorySnapshot = await db.collection('location_history')
                .where('bus_id', '==', busId)
                .where('timestamp', '<', cutoff)
                .limit(100)
                .get();

            const batch = db.batch();
            oldHistorySnapshot.docs.forEach(doc => {
                batch.delete(doc.ref);
            });
            
            if (!oldHistorySnapshot.empty) {
                await batch.commit();
            }

        } catch (error) {
            console.error('Error storing location history:', error);
        }
    }

    // Check for location-based alerts
    async checkLocationAlerts(busId, locationData) {
        try {
            const { latitude, longitude, speed } = locationData;

            // Speed limit alert
            if (speed > 80) { // 80 km/h speed limit
                await this.createAlert({
                    type: 'speed_limit_exceeded',
                    bus_id: busId,
                    message: `Bus ${busId} exceeded speed limit: ${speed} km/h`,
                    severity: 'high',
                    location: { latitude, longitude },
                    data: { speed }
                });
            }

            // Check geofencing (simplified - in production, use proper geofencing)
            const isInServiceArea = await this.checkServiceArea(latitude, longitude);
            
            if (!isInServiceArea) {
                await this.createAlert({
                    type: 'out_of_service_area',
                    bus_id: busId,
                    message: `Bus ${busId} is outside service area`,
                    severity: 'medium',
                    location: { latitude, longitude }
                });
            }

        } catch (error) {
            console.error('Error checking location alerts:', error);
        }
    }

    // Check if location is within service area
    async checkServiceArea(latitude, longitude) {
        // Simplified service area check
        // In production, this would check against actual geofence polygons
        const serviceCenter = { lat: 28.6139, lng: 77.2090 }; // Delhi
        const maxDistance = 50000; // 50km radius

        const distance = this.calculateDistance(
            latitude, longitude,
            serviceCenter.lat, serviceCenter.lng
        );

        return distance <= maxDistance;
    }

    // Create system alert
    async createAlert(alertData) {
        try {
            await db.collection('system_alerts').add({
                ...alertData,
                resolved: false,
                created_at: admin.firestore.FieldValue.serverTimestamp()
            });
        } catch (error) {
            console.error('Error creating alert:', error);
        }
    }

    // Get location history for a bus
    async getLocationHistory(busId, hours = 1) {
        try {
            const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
            
            const snapshot = await db.collection('location_history')
                .where('bus_id', '==', busId)
                .where('timestamp', '>=', cutoff)
                .orderBy('timestamp', 'desc')
                .limit(100)
                .get();

            return snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data(),
                timestamp: doc.data().timestamp.toDate()
            }));

        } catch (error) {
            console.error('Error fetching location history:', error);
            return [];
        }
    }

    // Get nearby buses using geohashing
    async getNearbyBuses(centerLat, centerLng, radiusKm = 5) {
        try {
            const center = [centerLat, centerLng];
            const radiusInM = radiusKm * 1000;

            // Generate geohash bounds for efficient querying
            const bounds = this.getGeohashBounds(center, radiusInM);
            
            const buses = [];
            
            // Query buses within geohash bounds
            for (const bound of bounds) {
                const snapshot = await db.collection('buses')
                    .where('location_hash', '>=', bound.lower)
                    .where('location_hash', '<=', bound.upper)
                    .where('status', '==', 'active')
                    .get();

                snapshot.docs.forEach(doc => {
                    const bus = { id: doc.id, ...doc.data() };
                    
                    // Double-check distance
                    const distance = this.calculateDistance(
                        centerLat, centerLng,
                        bus.location.latitude, bus.location.longitude
                    );

                    if (distance <= radiusInM) {
                        bus.distance = Math.round(distance);
                        buses.push(bus);
                    }
                });
            }

            // Remove duplicates and sort by distance
            const uniqueBuses = buses.filter((bus, index, self) => 
                index === self.findIndex(b => b.id === bus.id)
            );

            return uniqueBuses.sort((a, b) => a.distance - b.distance);

        } catch (error) {
            console.error('Error finding nearby buses:', error);
            return [];
        }
    }

    // Generate geohash bounds for efficient querying
    getGeohashBounds(center, radiusInM) {
        // Simplified geohash bounds generation
        // In production, use a proper geohash library
        const hash = geoHash(center);
        const precision = Math.max(1, Math.min(8, Math.floor(8 - Math.log10(radiusInM / 1000))));
        
        const baseHash = hash.substring(0, precision);
        
        return [{
            lower: baseHash,
            upper: baseHash + '~'
        }];
    }

    // Start real-time tracking for a bus
    startTracking(busId, interval = 30000) {
        if (this.trackingIntervals.has(busId)) {
            this.stopTracking(busId);
        }

        const intervalId = setInterval(async () => {
            try {
                // In a real system, this would trigger the bus device to send GPS data
                console.log(`Requesting GPS update from bus ${busId}`);
                
                // Simulate GPS data request
                // In production, this would communicate with the bus device
                
            } catch (error) {
                console.error(`Error in tracking interval for bus ${busId}:`, error);
            }
        }, interval);

        this.trackingIntervals.set(busId, intervalId);
    }

    // Stop real-time tracking for a bus
    stopTracking(busId) {
        const intervalId = this.trackingIntervals.get(busId);
        if (intervalId) {
            clearInterval(intervalId);
            this.trackingIntervals.delete(busId);
        }
    }

    // Clean up old location data
    async cleanupOldData(daysToKeep = 7) {
        try {
            const cutoff = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000);
            
            const oldDataSnapshot = await db.collection('location_history')
                .where('timestamp', '<', cutoff)
                .limit(1000)
                .get();

            if (!oldDataSnapshot.empty) {
                const batch = db.batch();
                oldDataSnapshot.docs.forEach(doc => {
                    batch.delete(doc.ref);
                });
                await batch.commit();
                
                console.log(`Cleaned up ${oldDataSnapshot.size} old location records`);
            }

        } catch (error) {
            console.error('Error cleaning up old location data:', error);
        }
    }
}

module.exports = new GPSTrackingService();
