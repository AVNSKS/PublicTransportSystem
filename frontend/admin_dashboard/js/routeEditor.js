class RouteEditor {
    constructor() {
        this.db = firebase.firestore();
        this.map = null;
        this.directionsService = null;
        this.directionsRenderer = null;
        this.routes = [];
        this.stops = [];
        this.currentRoute = null;
        this.editMode = false;
        this.routeMarkers = [];
        this.initializeRouteEditor();
    }

    async initializeRouteEditor() {
        await this.loadRoutes();
        await this.loadStops();
        this.initializeMap();
        this.setupEventListeners();
        this.renderRoutesList();
    }

    async loadRoutes() {
        try {
            const snapshot = await this.db.collection('routes').get();
            this.routes = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error loading routes:', error);
        }
    }

    async loadStops() {
        try {
            const snapshot = await this.db.collection('stops').get();
            this.stops = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error loading stops:', error);
        }
    }

    initializeMap() {
        const mapElement = document.getElementById('routeEditorMap');
        
        this.map = new google.maps.Map(mapElement, {
            zoom: 12,
            center: { lat: 28.6139, lng: 77.2090 }, // Delhi
            mapTypeControl: false,
            fullscreenControl: false,
            streetViewControl: false
        });

        this.directionsService = new google.maps.DirectionsService();
        this.directionsRenderer = new google.maps.DirectionsRenderer({
            draggable: true,
            polylineOptions: {
                strokeColor: '#2196F3',
                strokeWeight: 6,
                strokeOpacity: 0.8
            }
        });

        this.directionsRenderer.setMap(this.map);
        
        // Add existing stops to map
        this.displayStopsOnMap();

        // Handle route editing
        this.directionsRenderer.addListener('directions_changed', () => {
            if (this.editMode) {
                this.updateRouteFromDirections();
            }
        });

        // Handle map clicks for adding stops
        this.map.addListener('click', (event) => {
            if (this.editMode) {
                this.addStopAtLocation(event.latLng);
            }
        });
    }

    displayStopsOnMap() {
        this.stops.forEach(stop => {
            const marker = new google.maps.Marker({
                position: {
                    lat: stop.location.latitude,
                    lng: stop.location.longitude
                },
                map: this.map,
                title: stop.name,
                icon: {
                    url: 'https://maps.google.com/mapfiles/ms/icons/bus.png',
                    scaledSize: new google.maps.Size(32, 32)
                }
            });

            const infoWindow = new google.maps.InfoWindow({
                content: `
                    <div style="padding: 10px;">
                        <h4>${stop.name}</h4>
                        <p><strong>ID:</strong> ${stop.id}</p>
                        <p><strong>Routes:</strong> ${stop.routes ? stop.routes.join(', ') : 'None'}</p>
                        <button onclick="routeEditor.editStop('${stop.id}')" class="btn btn-sm btn-primary">Edit</button>
                    </div>
                `
            });

            marker.addListener('click', () => {
                infoWindow.open(this.map, marker);
            });
        });
    }

    setupEventListeners() {
        document.getElementById('createRouteBtn').addEventListener('click', () => {
            this.startNewRoute();
        });

        document.getElementById('saveRouteBtn').addEventListener('click', () => {
            this.saveCurrentRoute();
        });

        document.getElementById('cancelEditBtn').addEventListener('click', () => {
            this.cancelEdit();
        });
    }

    renderRoutesList() {
        const routesList = document.getElementById('routesList');
        
        if (this.routes.length === 0) {
            routesList.innerHTML = '<p class="empty-message">No routes found. Create your first route!</p>';
            return;
        }

        routesList.innerHTML = this.routes.map(route => `
            <div class="route-item ${this.currentRoute?.id === route.id ? 'active' : ''}" 
                 onclick="routeEditor.selectRoute('${route.id}')">
                <div class="route-info">
                    <h4>${route.name}</h4>
                    <div class="route-meta">
                        <span>📍 ${route.stops ? route.stops.length : 0} stops</span>
                        <span>📏 ${route.distance ? (route.distance / 1000).toFixed(1) : '0'} km</span>
                        <span>⏱️ ${route.estimated_duration ? Math.round(route.estimated_duration / 60) : 0} min</span>
                    </div>
                    <div class="route-status">
                        <span class="status-badge ${route.active ? 'active' : 'inactive'}">
                            ${route.active ? 'Active' : 'Inactive'}
                        </span>
                    </div>
                </div>
                <div class="route-actions">
                    <button onclick="event.stopPropagation(); routeEditor.editRoute('${route.id}')" 
                            class="btn btn-sm btn-primary">Edit</button>
                    <button onclick="event.stopPropagation(); routeEditor.toggleRouteStatus('${route.id}')" 
                            class="btn btn-sm ${route.active ? 'btn-warning' : 'btn-success'}">
                        ${route.active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button onclick="event.stopPropagation(); routeEditor.deleteRoute('${route.id}')" 
                            class="btn btn-sm btn-danger">Delete</button>
                </div>
            </div>
        `).join('');
    }

    selectRoute(routeId) {
        this.currentRoute = this.routes.find(r => r.id === routeId);
        if (this.currentRoute) {
            this.displayRouteOnMap(this.currentRoute);
            this.renderRoutesList();
        }
    }

    displayRouteOnMap(route) {
        if (!route.stops || route.stops.length < 2) {
            console.warn('Route has insufficient stops for display');
            return;
        }

        // Get stop coordinates
        const waypoints = [];
        let origin = null;
        let destination = null;

        route.stops.forEach((stopId, index) => {
            const stop = this.stops.find(s => s.id === stopId);
            if (stop) {
                const location = {
                    lat: stop.location.latitude,
                    lng: stop.location.longitude
                };

                if (index === 0) {
                    origin = location;
                } else if (index === route.stops.length - 1) {
                    destination = location;
                } else {
                    waypoints.push({ location: location, stopover: true });
                }
            }
        });

        if (origin && destination) {
            this.directionsService.route({
                origin: origin,
                destination: destination,
                waypoints: waypoints,
                travelMode: google.maps.TravelMode.DRIVING,
                optimizeWaypoints: false
            }, (result, status) => {
                if (status === 'OK') {
                    this.directionsRenderer.setDirections(result);
                } else {
                    console.error('Directions request failed:', status);
                }
            });
        }
    }

    startNewRoute() {
        this.editMode = true;
        this.currentRoute = {
            id: null,
            name: '',
            stops: [],
            schedule: [],
            estimated_duration: 0,
            distance: 0,
            active: false
        };

        // Clear map
        this.directionsRenderer.setDirections({ routes: [] });
        
        // Show route controls
        document.querySelector('.route-controls').style.display = 'flex';
        
        // Prompt for route name
        const routeName = prompt('Enter route name:');
        if (routeName) {
            this.currentRoute.name = routeName;
            this.showNotification('Click on the map to add stops for the new route', 'info');
        } else {
            this.cancelEdit();
        }
    }

    editRoute(routeId) {
        this.selectRoute(routeId);
        this.editMode = true;
        document.querySelector('.route-controls').style.display = 'flex';
        this.showNotification('Route editing mode activated. Modify stops by dragging or clicking on the map', 'info');
    }

    addStopAtLocation(latLng) {
        if (!this.editMode) return;

        const stopName = prompt('Enter stop name:');
        if (!stopName) return;

        // Create temporary stop
        const tempStopId = `temp_${Date.now()}`;
        const newStop = {
            id: tempStopId,
            name: stopName,
            location: {
                latitude: latLng.lat(),
                longitude: latLng.lng()
            },
            routes: [this.currentRoute.id || 'new_route'],
            facilities: [],
            accessibility: {}
        };

        // Add to current route
        this.currentRoute.stops = this.currentRoute.stops || [];
        this.currentRoute.stops.push(tempStopId);

        // Add marker
        const marker = new google.maps.Marker({
            position: latLng,
            map: this.map,
            title: stopName,
            icon: {
                url: 'https://maps.google.com/mapfiles/ms/icons/red-dot.png',
                scaledSize: new google.maps.Size(32, 32)
            }
        });

        this.routeMarkers.push({ marker, stop: newStop });

        // Update route display
        this.updateRouteFromStops();
    }

    updateRouteFromStops() {
        if (!this.currentRoute || !this.currentRoute.stops || this.currentRoute.stops.length < 2) {
            return;
        }

        const waypoints = [];
        let origin = null;
        let destination = null;

        this.currentRoute.stops.forEach((stopId, index) => {
            let stop = this.stops.find(s => s.id === stopId);
            
            // Check temporary stops
            if (!stop) {
                const tempMarker = this.routeMarkers.find(rm => rm.stop.id === stopId);
                if (tempMarker) {
                    stop = tempMarker.stop;
                }
            }

            if (stop) {
                const location = {
                    lat: stop.location.latitude,
                    lng: stop.location.longitude
                };

                if (index === 0) {
                    origin = location;
                } else if (index === this.currentRoute.stops.length - 1) {
                    destination = location;
                } else {
                    waypoints.push({ location: location, stopover: true });
                }
            }
        });

        if (origin && destination) {
            this.directionsService.route({
                origin: origin,
                destination: destination,
                waypoints: waypoints,
                travelMode: google.maps.TravelMode.DRIVING
            }, (result, status) => {
                if (status === 'OK') {
                    this.directionsRenderer.setDirections(result);
                    
                    // Update route statistics
                    const route = result.routes[0];
                    if (route) {
                        this.currentRoute.distance = route.legs.reduce((total, leg) => total + leg.distance.value, 0);
                        this.currentRoute.estimated_duration = route.legs.reduce((total, leg) => total + leg.duration.value, 0);
                    }
                }
            });
        }
    }

    updateRouteFromDirections() {
        const directions = this.directionsRenderer.getDirections();
        if (directions && directions.routes.length > 0) {
            const route = directions.routes[0];
            
            // Update route statistics
            this.currentRoute.distance = route.legs.reduce((total, leg) => total + leg.distance.value, 0);
            this.currentRoute.estimated_duration = route.legs.reduce((total, leg) => total + leg.duration.value, 0);
        }
    }

    async saveCurrentRoute() {
        if (!this.currentRoute || !this.currentRoute.name) {
            this.showNotification('Please provide a route name', 'error');
            return;
        }

        if (!this.currentRoute.stops || this.currentRoute.stops.length < 2) {
            this.showNotification('Route must have at least 2 stops', 'error');
            return;
        }

        try {
            // Save new stops first
            for (const markerData of this.routeMarkers) {
                if (markerData.stop.id.startsWith('temp_')) {
                    const newStopId = `stop_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                    const stopData = {
                        ...markerData.stop,
                        id: undefined, // Remove temp ID
                        created_at: firebase.firestore.FieldValue.serverTimestamp()
                    };
                    
                    await this.db.collection('stops').doc(newStopId).set(stopData);
                    
                    // Update route stops array
                    const tempIndex = this.currentRoute.stops.indexOf(markerData.stop.id);
                    if (tempIndex !== -1) {
                        this.currentRoute.stops[tempIndex] = newStopId;
                    }
                }
            }

            // Save route
            const routeData = {
                name: this.currentRoute.name,
                stops: this.currentRoute.stops,
                schedule: this.currentRoute.schedule || [],
                estimated_duration: this.currentRoute.estimated_duration || 0,
                distance: this.currentRoute.distance || 0,
                active: this.currentRoute.active || false,
                updated_at: firebase.firestore.FieldValue.serverTimestamp()
            };

            if (this.currentRoute.id) {
                // Update existing route
                await this.db.collection('routes').doc(this.currentRoute.id).update(routeData);
                this.showNotification('Route updated successfully!', 'success');
            } else {
                // Create new route
                routeData.created_at = firebase.firestore.FieldValue.serverTimestamp();
                const docRef = await this.db.collection('routes').add(routeData);
                this.currentRoute.id = docRef.id;
                this.showNotification('Route created successfully!', 'success');
            }

            // Reload data and update UI
            await this.loadRoutes();
            await this.loadStops();
            this.renderRoutesList();
            this.cancelEdit();

        } catch (error) {
            console.error('Error saving route:', error);
            this.showNotification('Error saving route. Please try again.', 'error');
        }
    }

    cancelEdit() {
        this.editMode = false;
        this.currentRoute = null;
        
        // Clear temporary markers
        this.routeMarkers.forEach(markerData => {
            markerData.marker.setMap(null);
        });
        this.routeMarkers = [];

        // Hide route controls
        document.querySelector('.route-controls').style.display = 'none';
        
        // Clear directions
        this.directionsRenderer.setDirections({ routes: [] });
    }

    async toggleRouteStatus(routeId) {
        try {
            const route = this.routes.find(r => r.id === routeId);
            if (!route) return;

            await this.db.collection('routes').doc(routeId).update({
                active: !route.active,
                updated_at: firebase.firestore.FieldValue.serverTimestamp()
            });

            // Update local data
            route.active = !route.active;
            this.renderRoutesList();
            
            this.showNotification(
                `Route ${route.active ? 'activated' : 'deactivated'} successfully!`, 
                'success'
            );

        } catch (error) {
            console.error('Error updating route status:', error);
            this.showNotification('Error updating route status', 'error');
        }
    }

    async deleteRoute(routeId) {
        if (!confirm('Are you sure you want to delete this route? This action cannot be undone.')) {
            return;
        }

        try {
            await this.db.collection('routes').doc(routeId).delete();
            
            // Remove from local array
            this.routes = this.routes.filter(r => r.id !== routeId);
            this.renderRoutesList();
            
            // Clear map if this was the current route
            if (this.currentRoute && this.currentRoute.id === routeId) {
                this.currentRoute = null;
                this.directionsRenderer.setDirections({ routes: [] });
            }
            
            this.showNotification('Route deleted successfully!', 'success');

        } catch (error) {
            console.error('Error deleting route:', error);
            this.showNotification('Error deleting route', 'error');
        }
    }

    editStop(stopId) {
        const stop = this.stops.find(s => s.id === stopId);
        if (!stop) return;

        const newName = prompt('Enter new stop name:', stop.name);
        if (newName && newName !== stop.name) {
            this.updateStop(stopId, { name: newName });
        }
    }

    async updateStop(stopId, updates) {
        try {
            await this.db.collection('stops').doc(stopId).update({
                ...updates,
                updated_at: firebase.firestore.FieldValue.serverTimestamp()
            });

            // Update local data
            const stop = this.stops.find(s => s.id === stopId);
            if (stop) {
                Object.assign(stop, updates);
            }

            this.showNotification('Stop updated successfully!', 'success');

        } catch (error) {
            console.error('Error updating stop:', error);
            this.showNotification('Error updating stop', 'error');
        }
    }

    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <div class="notification-content">
                <span>${message}</span>
                <button class="notification-close">&times;</button>
            </div>
        `;

        document.body.appendChild(notification);

        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 5000);

        notification.querySelector('.notification-close').addEventListener('click', () => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        });
    }
}

// Initialize route editor
const routeEditor = new RouteEditor();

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
