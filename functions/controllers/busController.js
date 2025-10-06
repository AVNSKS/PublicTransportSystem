const express = require('express');
const admin = require('firebase-admin');
const { geoHash } = require('geofire-common');

const router = express.Router();
const db = admin.firestore();

// Get nearby buses
router.get('/nearby', async (req, res) => {
    try {
        const { lat, lng, radius = 5000 } = req.query;
        
        if (!lat || !lng) {
            return res.status(400).json({ error: 'Latitude and longitude are required' });
        }

        const latitude = parseFloat(lat);
        const longitude = parseFloat(lng);
        const radiusInKm = parseInt(radius) / 1000;

        // Get all active buses (in production, use geohashing for efficiency)
        const busesSnapshot = await db.collection('buses')
            .where('status', '==', 'active')
            .get();

        const nearbyBuses = [];
        
        busesSnapshot.forEach(doc => {
            const bus = { id: doc.id, ...doc.data() };
            
            if (bus.location) {
                const distance = calculateDistance(
                    latitude, longitude,
                    bus.location.latitude, bus.location.longitude
                );
                
                if (distance <= radiusInKm) {
                    bus.distance = Math.round(distance * 1000); // Convert to meters
                    nearbyBuses.push(bus);
                }
            }
        });

        // Sort by distance
        nearbyBuses.sort((a, b) => a.distance - b.distance);

        res.json({
            success: true,
            buses: nearbyBuses,
            count: nearbyBuses.length
        });

    } catch (error) {
        console.error('Error fetching nearby buses:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get bus by ID
router.get('/:busId', async (req, res) => {
    try {
        const { busId } = req.params;
        
        const busDoc = await db.collection('buses').doc(busId).get();
        
        if (!busDoc.exists) {
            return res.status(404).json({ error: 'Bus not found' });
        }

        const bus = { id: busDoc.id, ...busDoc.data() };
        
        res.json({
            success: true,
            bus: bus
        });

    } catch (error) {
        console.error('Error fetching bus:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update bus location (for GPS tracking)
router.put('/:busId/location', async (req, res) => {
    try {
        const { busId } = req.params;
        const { latitude, longitude, speed, heading } = req.body;

        if (!latitude || !longitude) {
            return res.status(400).json({ error: 'Latitude and longitude are required' });
        }

        const updateData = {
            location: new admin.firestore.GeoPoint(latitude, longitude),
            speed: speed || 0,
            heading: heading || 0,
            last_updated: admin.firestore.FieldValue.serverTimestamp()
        };

        await db.collection('buses').doc(busId).update(updateData);

        res.json({
            success: true,
            message: 'Location updated successfully'
        });

    } catch (error) {
        console.error('Error updating bus location:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update bus passenger load
router.put('/:busId/load', async (req, res) => {
    try {
        const { busId } = req.params;
        const { passengers_boarding, passengers_alighting } = req.body;

        const busDoc = await db.collection('buses').doc(busId).get();
        
        if (!busDoc.exists) {
            return res.status(404).json({ error: 'Bus not found' });
        }

        const currentLoad = busDoc.data().current_load || 0;
        const newLoad = Math.max(0, currentLoad + (passengers_boarding || 0) - (passengers_alighting || 0));

        await db.collection('buses').doc(busId).update({
            current_load: newLoad,
            last_updated: admin.firestore.FieldValue.serverTimestamp()
        });

        res.json({
            success: true,
            current_load: newLoad,
            message: 'Passenger load updated successfully'
        });

    } catch (error) {
        console.error('Error updating passenger load:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get all buses for admin
router.get('/', async (req, res) => {
    try {
        const { status, route_id, limit = 50 } = req.query;
        
        let query = db.collection('buses');
        
        if (status) {
            query = query.where('status', '==', status);
        }
        
        if (route_id) {
            query = query.where('route_id', '==', route_id);
        }
        
        query = query.limit(parseInt(limit));
        
        const snapshot = await query.get();
        const buses = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        res.json({
            success: true,
            buses: buses,
            count: buses.length
        });

    } catch (error) {
        console.error('Error fetching buses:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create new bus (admin only)
router.post('/', async (req, res) => {
    try {
        const { bus_id, route_id, capacity, location } = req.body;

        if (!bus_id || !route_id || !capacity) {
            return res.status(400).json({ 
                error: 'Bus ID, route ID, and capacity are required' 
            });
        }

        // Check if bus already exists
        const existingBus = await db.collection('buses').doc(bus_id).get();
        if (existingBus.exists) {
            return res.status(409).json({ error: 'Bus already exists' });
        }

        const newBus = {
            route_id: route_id,
            capacity: parseInt(capacity),
            current_load: 0,
            speed: 0,
            status: 'offline',
            location: location ? 
                new admin.firestore.GeoPoint(location.latitude, location.longitude) :
                new admin.firestore.GeoPoint(0, 0),
            created_at: admin.firestore.FieldValue.serverTimestamp(),
            last_updated: admin.firestore.FieldValue.serverTimestamp()
        };

        await db.collection('buses').doc(bus_id).set(newBus);

        res.status(201).json({
            success: true,
            message: 'Bus created successfully',
            bus: { id: bus_id, ...newBus }
        });

    } catch (error) {
        console.error('Error creating bus:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update bus status
router.put('/:busId/status', async (req, res) => {
    try {
        const { busId } = req.params;
        const { status } = req.body;

        if (!['active', 'offline', 'maintenance'].includes(status)) {
            return res.status(400).json({ 
                error: 'Invalid status. Must be active, offline, or maintenance' 
            });
        }

        await db.collection('buses').doc(busId).update({
            status: status,
            last_updated: admin.firestore.FieldValue.serverTimestamp()
        });

        res.json({
            success: true,
            message: 'Bus status updated successfully'
        });

    } catch (error) {
        console.error('Error updating bus status:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Helper function to calculate distance between two points
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the Earth in kilometers
    const dLat = deg2rad(lat2 - lat1);
    const dLon = deg2rad(lon2 - lon1);
    
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
        Math.sin(dLon/2) * Math.sin(dLon/2);
    
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distance = R * c; // Distance in kilometers
    
    return distance;
}

function deg2rad(deg) {
    return deg * (Math.PI/180);
}

module.exports = router;
