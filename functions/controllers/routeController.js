const express = require('express');
const admin = require('firebase-admin');

const router = express.Router();
const db = admin.firestore();

// Get all routes
router.get('/', async (req, res) => {
    try {
        const { active, limit = 50 } = req.query;
        
        let query = db.collection('routes');
        
        if (active !== undefined) {
            query = query.where('active', '==', active === 'true');
        }
        
        query = query.limit(parseInt(limit));
        
        const snapshot = await query.get();
        const routes = [];

        for (const doc of snapshot.docs) {
            const route = { id: doc.id, ...doc.data() };
            
            // Get stops details for each route
            if (route.stops && route.stops.length > 0) {
                const stopsDetails = [];
                
                for (const stopId of route.stops) {
                    const stopDoc = await db.collection('stops').doc(stopId).get();
                    if (stopDoc.exists) {
                        stopsDetails.push({ id: stopDoc.id, ...stopDoc.data() });
                    }
                }
                
                route.stops_details = stopsDetails;
            }
            
            routes.push(route);
        }

        res.json({
            success: true,
            routes: routes,
            count: routes.length
        });

    } catch (error) {
        console.error('Error fetching routes:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get specific route
router.get('/:routeId', async (req, res) => {
    try {
        const { routeId } = req.params;
        
        const routeDoc = await db.collection('routes').doc(routeId).get();
        
        if (!routeDoc.exists) {
            return res.status(404).json({ error: 'Route not found' });
        }

        const route = { id: routeDoc.id, ...routeDoc.data() };
        
        // Get stops details
        if (route.stops && route.stops.length > 0) {
            const stopsDetails = [];
            
            for (const stopId of route.stops) {
                const stopDoc = await db.collection('stops').doc(stopId).get();
                if (stopDoc.exists) {
                    stopsDetails.push({ id: stopDoc.id, ...stopDoc.data() });
                }
            }
            
            route.stops_details = stopsDetails;
        }

        // Get buses on this route
        const busesSnapshot = await db.collection('buses')
            .where('route_id', '==', routeId)
            .get();
        
        route.buses = busesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        res.json({
            success: true,
            route: route
        });

    } catch (error) {
        console.error('Error fetching route:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Create new route
router.post('/', async (req, res) => {
    try {
        const { name, stops, schedule, active = false } = req.body;

        if (!name || !stops || !Array.isArray(stops) || stops.length < 2) {
            return res.status(400).json({ 
                error: 'Route name and at least 2 stops are required' 
            });
        }

        // Validate that all stops exist
        for (const stopId of stops) {
            const stopDoc = await db.collection('stops').doc(stopId).get();
            if (!stopDoc.exists) {
                return res.status(400).json({ 
                    error: `Stop ${stopId} does not exist` 
                });
            }
        }

        // Calculate estimated duration and distance (simplified)
        const estimatedDuration = stops.length * 3 * 60; // 3 minutes per stop
        const estimatedDistance = stops.length * 1000; // 1km between stops

        const newRoute = {
            name: name,
            stops: stops,
            schedule: schedule || [],
            estimated_duration: estimatedDuration,
            distance: estimatedDistance,
            active: active,
            created_at: admin.firestore.FieldValue.serverTimestamp(),
            updated_at: admin.firestore.FieldValue.serverTimestamp()
        };

        const docRef = await db.collection('routes').add(newRoute);

        // Update stops to include this route
        for (const stopId of stops) {
            const stopDoc = await db.collection('stops').doc(stopId).get();
            if (stopDoc.exists) {
                const stopData = stopDoc.data();
                const routes = stopData.routes || [];
                
                if (!routes.includes(docRef.id)) {
                    routes.push(docRef.id);
                    await db.collection('stops').doc(stopId).update({ routes: routes });
                }
            }
        }

        res.status(201).json({
            success: true,
            message: 'Route created successfully',
            route: { id: docRef.id, ...newRoute }
        });

    } catch (error) {
        console.error('Error creating route:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Update route
router.put('/:routeId', async (req, res) => {
    try {
        const { routeId } = req.params;
        const { name, stops, schedule, active } = req.body;

        const routeDoc = await db.collection('routes').doc(routeId).get();
        
        if (!routeDoc.exists) {
            return res.status(404).json({ error: 'Route not found' });
        }

        const updateData = {
            updated_at: admin.firestore.FieldValue.serverTimestamp()
        };

        if (name) updateData.name = name;
        if (active !== undefined) updateData.active = active;
        
        if (stops && Array.isArray(stops) && stops.length >= 2) {
            // Validate stops exist
            for (const stopId of stops) {
                const stopDoc = await db.collection('stops').doc(stopId).get();
                if (!stopDoc.exists) {
                    return res.status(400).json({ 
                        error: `Stop ${stopId} does not exist` 
                    });
                }
            }
            
            updateData.stops = stops;
            updateData.estimated_duration = stops.length * 3 * 60;
            updateData.distance = stops.length * 1000;
        }
        
        if (schedule) updateData.schedule = schedule;

        await db.collection('routes').doc(routeId).update(updateData);

        res.json({
            success: true,
            message: 'Route updated successfully'
        });

    } catch (error) {
        console.error('Error updating route:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Delete route
router.delete('/:routeId', async (req, res) => {
    try {
        const { routeId } = req.params;

        const routeDoc = await db.collection('routes').doc(routeId).get();
        
        if (!routeDoc.exists) {
            return res.status(404).json({ error: 'Route not found' });
        }

        const routeData = routeDoc.data();

        // Remove route from stops
        if (routeData.stops) {
            for (const stopId of routeData.stops) {
                const stopDoc = await db.collection('stops').doc(stopId).get();
                if (stopDoc.exists) {
                    const stopData = stopDoc.data();
                    const routes = (stopData.routes || []).filter(r => r !== routeId);
                    await db.collection('stops').doc(stopId).update({ routes: routes });
                }
            }
        }

        // Update buses on this route to offline status
        const busesSnapshot = await db.collection('buses')
            .where('route_id', '==', routeId)
            .get();

        const batch = db.batch();
        busesSnapshot.docs.forEach(doc => {
            batch.update(doc.ref, { 
                status: 'offline',
                updated_at: admin.firestore.FieldValue.serverTimestamp()
            });
        });
        
        // Delete the route
        batch.delete(db.collection('routes').doc(routeId));
        
        await batch.commit();

        res.json({
            success: true,
            message: 'Route deleted successfully'
        });

    } catch (error) {
        console.error('Error deleting route:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Plan optimal route between two points
router.post('/plan', async (req, res) => {
    try {
        const { origin, destination, preferences = {} } = req.body;

        if (!origin || !destination) {
            return res.status(400).json({ 
                error: 'Origin and destination coordinates are required' 
            });
        }

        // Import route optimization algorithm
        const routeOptimization = require('../algorithms/routeOptimization');
        
        const routeOptions = await routeOptimization.planOptimalRoute(
            origin, 
            destination, 
            preferences
        );

        res.json({
            success: true,
            route_options: routeOptions,
            count: routeOptions.length
        });

    } catch (error) {
        console.error('Error planning route:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get route performance statistics
router.get('/:routeId/performance', async (req, res) => {
    try {
        const { routeId } = req.params;
        const { days = 7 } = req.query;

        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - parseInt(days));

        const analyticsSnapshot = await db.collection('analytics')
            .where('route_performance.route_id', '==', routeId)
            .where('date', '>=', cutoffDate.toISOString().split('T')[0])
            .get();

        let totalTrips = 0;
        let onTimeTrips = 0;
        let totalDelay = 0;
        let totalPassengers = 0;

        analyticsSnapshot.forEach(doc => {
            const data = doc.data();
            if (data.route_performance) {
                totalTrips += data.route_performance.total_trips || 0;
                onTimeTrips += data.route_performance.on_time_trips || 0;
                totalDelay += data.route_performance.total_delay || 0;
                totalPassengers += data.route_performance.total_passengers || 0;
            }
        });

        const performance = {
            route_id: routeId,
            period_days: parseInt(days),
            total_trips: totalTrips,
            on_time_performance: totalTrips > 0 ? Math.round((onTimeTrips / totalTrips) * 100) : 0,
            average_delay: totalTrips > 0 ? Math.round(totalDelay / totalTrips) : 0,
            total_passengers: totalPassengers,
            average_passengers_per_trip: totalTrips > 0 ? Math.round(totalPassengers / totalTrips) : 0
        };

        res.json({
            success: true,
            performance: performance
        });

    } catch (error) {
        console.error('Error fetching route performance:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;
