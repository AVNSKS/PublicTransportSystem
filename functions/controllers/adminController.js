const express = require('express');
const admin = require('firebase-admin');

const router = express.Router();
const db = admin.firestore();

// Admin authentication middleware
const authenticateAdmin = async (req, res, next) => {
    try {
        const token = req.headers.authorization?.split(' ')[1];
        
        if (!token) {
            return res.status(401).json({ error: 'No authentication token provided' });
        }

        const decodedToken = await admin.auth().verifyIdToken(token);
        
        // Check if user has admin role
        const userDoc = await db.collection('users').doc(decodedToken.uid).get();
        
        if (!userDoc.exists || userDoc.data().role !== 'admin') {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }

        req.user = decodedToken;
        next();
    } catch (error) {
        console.error('Authentication error:', error);
        res.status(401).json({ error: 'Invalid authentication token' });
    }
};

// Apply admin authentication to all routes
router.use(authenticateAdmin);

// Get system overview
router.get('/overview', async (req, res) => {
    try {
        const [busesSnapshot, routesSnapshot, stopsSnapshot, predictionsSnapshot] = await Promise.all([
            db.collection('buses').get(),
            db.collection('routes').get(),
            db.collection('stops').get(),
            db.collection('predictions').where('predicted_arrival', '>', new Date()).get()
        ]);

        const activeBuses = busesSnapshot.docs.filter(doc => doc.data().status === 'active').length;
        const activeRoutes = routesSnapshot.docs.filter(doc => doc.data().active === true).length;
        const totalPassengers = busesSnapshot.docs.reduce((sum, doc) => sum + (doc.data().current_load || 0), 0);

        // Calculate average delay from recent analytics
        const recentAnalytics = await db.collection('analytics')
            .where('date', '>=', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0])
            .get();

        let totalDelays = 0;
        let delayCount = 0;

        recentAnalytics.forEach(doc => {
            const data = doc.data();
            if (data.delays && Array.isArray(data.delays)) {
                totalDelays += data.delays.reduce((sum, delay) => sum + delay, 0);
                delayCount += data.delays.length;
            }
        });

        const averageDelay = delayCount > 0 ? Math.round(totalDelays / delayCount / 60) : 0;

        const overview = {
            active_buses: activeBuses,
            total_buses: busesSnapshot.size,
            active_routes: activeRoutes,
            total_routes: routesSnapshot.size,
            total_stops: stopsSnapshot.size,
            total_passengers: totalPassengers,
            active_predictions: predictionsSnapshot.size,
            average_delay_minutes: averageDelay,
            system_status: 'online',
            last_updated: new Date().toISOString()
        };

        res.json({
            success: true,
            overview: overview
        });

    } catch (error) {
        console.error('Error fetching system overview:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get system analytics
router.get('/analytics', async (req, res) => {
    try {
        const { period = '7d' } = req.query;
        
        let days = 7;
        if (period === '1d') days = 1;
        else if (period === '30d') days = 30;
        else if (period === '90d') days = 90;

        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - days);

        const analyticsSnapshot = await db.collection('analytics')
            .where('date', '>=', cutoffDate.toISOString().split('T')[0])
            .orderBy('date')
            .get();

        const analytics = {
            period: period,
            daily_metrics: [],
            summary: {
                total_trips: 0,
                total_passengers: 0,
                average_delay: 0,
                on_time_performance: 0
            }
        };

        let totalTrips = 0;
        let totalPassengers = 0;
        let totalDelay = 0;
        let onTimeTrips = 0;

        analyticsSnapshot.forEach(doc => {
            const data = doc.data();
            
            const dailyMetric = {
                date: data.date,
                trips: data.system_metrics?.total_trips || 0,
                passengers: data.passenger_patterns?.total_passengers || 0,
                delays: data.delays?.length || 0,
                average_delay: data.delays?.length > 0 ? 
                    data.delays.reduce((sum, delay) => sum + delay, 0) / data.delays.length : 0
            };

            analytics.daily_metrics.push(dailyMetric);

            // Update summary
            totalTrips += dailyMetric.trips;
            totalPassengers += dailyMetric.passengers;
            totalDelay += dailyMetric.average_delay * dailyMetric.delays;
            
            // Count on-time trips (delay <= 5 minutes)
            if (data.delays) {
                onTimeTrips += data.delays.filter(delay => delay <= 300).length;
            }
        });

        analytics.summary = {
            total_trips: totalTrips,
            total_passengers: totalPassengers,
            average_delay: totalTrips > 0 ? Math.round(totalDelay / totalTrips) : 0,
            on_time_performance: totalTrips > 0 ? Math.round((onTimeTrips / totalTrips) * 100) : 0
        };

        res.json({
            success: true,
            analytics: analytics
        });

    } catch (error) {
        console.error('Error fetching analytics:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get system performance metrics
router.get('/performance', async (req, res) => {
    try {
        // Simulate performance metrics - in production, these would be real metrics
        const performance = {
            api_response_time: Math.round(50 + Math.random() * 100), // 50-150ms
            prediction_accuracy: Math.round(92 + Math.random() * 8), // 92-100%
            system_uptime: 99.9,
            active_connections: Math.round(100 + Math.random() * 500), // 100-600
            memory_usage: Math.round(40 + Math.random() * 30), // 40-70%
            cpu_usage: Math.round(10 + Math.random() * 20), // 10-30%
            database_connections: Math.round(5 + Math.random() * 15), // 5-20
            last_updated: new Date().toISOString()
        };

        res.json({
            success: true,
            performance: performance
        });

    } catch (error) {
        console.error('Error fetching performance metrics:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// System control endpoints
router.post('/system/restart', async (req, res) => {
    try {
        // Log the restart request
        await db.collection('system_logs').add({
            action: 'system_restart_requested',
            admin_id: req.user.uid,
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });

        // In a real system, this would trigger a system restart
        console.log('System restart requested by admin:', req.user.uid);

        res.json({
            success: true,
            message: 'System restart initiated'
        });

    } catch (error) {
        console.error('Error restarting system:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Emergency stop all buses
router.post('/emergency/stop-all', async (req, res) => {
    try {
        const { reason } = req.body;

        // Update all active buses to maintenance status
        const busesSnapshot = await db.collection('buses')
            .where('status', '==', 'active')
            .get();

        const batch = db.batch();
        
        busesSnapshot.docs.forEach(doc => {
            batch.update(doc.ref, {
                status: 'maintenance',
                emergency_stop: true,
                emergency_reason: reason || 'Emergency stop activated',
                last_updated: admin.firestore.FieldValue.serverTimestamp()
            });
        });

        await batch.commit();

        // Log the emergency action
        await db.collection('system_logs').add({
            action: 'emergency_stop_all',
            admin_id: req.user.uid,
            reason: reason || 'Emergency stop activated',
            affected_buses: busesSnapshot.size,
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });

        res.json({
            success: true,
            message: `Emergency stop activated for ${busesSnapshot.size} buses`
        });

    } catch (error) {
        console.error('Error activating emergency stop:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get system logs
router.get('/logs', async (req, res) => {
    try {
        const { limit = 50, level = 'all' } = req.query;

        let query = db.collection('system_logs')
            .orderBy('timestamp', 'desc')
            .limit(parseInt(limit));

        if (level !== 'all') {
            query = query.where('level', '==', level);
        }

        const snapshot = await query.get();
        const logs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        res.json({
            success: true,
            logs: logs,
            count: logs.length
        });

    } catch (error) {
        console.error('Error fetching system logs:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Backup system data
router.post('/backup', async (req, res) => {
    try {
        const timestamp = new Date().toISOString();
        
        // In a real system, this would create a comprehensive backup
        const backupData = {
            timestamp: timestamp,
            admin_id: req.user.uid,
            collections: ['buses', 'routes', 'stops', 'analytics', 'predictions'],
            status: 'initiated'
        };

        const backupDoc = await db.collection('backups').add(backupData);

        // Log the backup request
        await db.collection('system_logs').add({
            action: 'backup_initiated',
            admin_id: req.user.uid,
            backup_id: backupDoc.id,
            timestamp: admin.firestore.FieldValue.serverTimestamp()
        });

        res.json({
            success: true,
            message: 'System backup initiated',
            backup_id: backupDoc.id
        });

    } catch (error) {
        console.error('Error initiating backup:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Get active alerts
router.get('/alerts', async (req, res) => {
    try {
        const alertsSnapshot = await db.collection('system_alerts')
            .where('resolved', '==', false)
            .orderBy('created_at', 'desc')
            .limit(20)
            .get();

        const alerts = alertsSnapshot.docs.map(doc => ({ 
            id: doc.id, 
            ...doc.data() 
        }));

        res.json({
            success: true,
            alerts: alerts,
            count: alerts.length
        });

    } catch (error) {
        console.error('Error fetching alerts:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Resolve alert
router.put('/alerts/:alertId/resolve', async (req, res) => {
    try {
        const { alertId } = req.params;
        const { resolution_notes } = req.body;

        await db.collection('system_alerts').doc(alertId).update({
            resolved: true,
            resolved_at: admin.firestore.FieldValue.serverTimestamp(),
            resolved_by: req.user.uid,
            resolution_notes: resolution_notes || ''
        });

        res.json({
            success: true,
            message: 'Alert resolved successfully'
        });

    } catch (error) {
        console.error('Error resolving alert:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;
