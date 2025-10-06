class BusTracker {
    constructor() {
        this.map = null;
        this.userLocation = null;
        this.busMarkers = new Map();
        this.trackingInterval = null;
        this.db = firebase.firestore();
    }

    async initializeMap() {
        try {
            console.log('🗺️ Starting map initialization...');
            
            // Check if map container exists
            const mapContainer = document.getElementById('map');
            if (!mapContainer) {
                throw new Error('Map container element not found');
            }
            
            console.log('✅ Map container found');
            
            // Clear any existing content
            mapContainer.innerHTML = '';
            
            // Get user location
            console.log('📍 Getting user location...');
            await this.getUserLocation();
            console.log('✅ User location:', this.userLocation);
            
            // Initialize Leaflet map with OpenStreetMap
            console.log('🗺️ Creating Leaflet map...');
            this.map = L.map('map').setView([this.userLocation.lat, this.userLocation.lng], 15);

            // Add OpenStreetMap tiles (free, no API key required)
            console.log('🌍 Adding map tiles...');
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
                maxZoom: 19
            }).addTo(this.map);

            // Add user location marker
            console.log('📍 Adding user marker...');
            this.userMarker = L.marker([this.userLocation.lat, this.userLocation.lng], {
                icon: L.divIcon({
                    className: 'user-location-marker',
                    html: `<div style="
                        width: 20px;
                        height: 20px;
                        background: #4285f4;
                        border: 3px solid white;
                        border-radius: 50%;
                        box-shadow: 0 2px 6px rgba(0,0,0,0.3);
                    "></div>`,
                    iconSize: [20, 20],
                    iconAnchor: [10, 10]
                })
            }).addTo(this.map)
              .bindPopup('📍 Your Location')
              .openPopup();

            // Add custom styles to the map container
            this.addMapStyles();
            
            // Start real-time tracking
            console.log('🚌 Starting real-time tracking...');
            this.startRealTimeTracking();
            
            console.log('🎉 Leaflet map initialized successfully!');
        } catch (error) {
            console.error('❌ Error initializing map:', error);
            this.showMapError(error);
        }
    }

    showMapError(error) {
        const mapContainer = document.getElementById('map');
        if (mapContainer) {
            mapContainer.innerHTML = `
                <div style="
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    height: 100%;
                    background: #ffebee;
                    flex-direction: column;
                    color: #c62828;
                    padding: 20px;
                    text-align: center;
                ">
                    <div style="font-size: 48px; margin-bottom: 20px;">❌</div>
                    <h3 style="margin: 0 0 10px 0;">Map Failed to Load</h3>
                    <p style="margin: 0 0 10px 0;">Error: ${error.message}</p>
                    <button onclick="location.reload()" style="
                        padding: 10px 20px;
                        background: #2196F3;
                        color: white;
                        border: none;
                        border-radius: 5px;
                        cursor: pointer;
                    ">Try Again</button>
                </div>
            `;
        }
    }

    addMapStyles() {
        // Add custom CSS for better map appearance
        const style = document.createElement('style');
        style.textContent = `
            .leaflet-container {
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            }
            .bus-marker {
                background: #FF5722;
                color: white;
                border: 2px solid white;
                border-radius: 50%;
                width: 30px !important;
                height: 30px !important;
                display: flex;
                align-items: center;
                justify-content: center;
                font-weight: bold;
                font-size: 12px;
                box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                animation: busMarkerPulse 2s infinite;
            }
            .bus-marker.active { background: #4CAF50; }
            .bus-marker.delayed { background: #FF9800; }
            .bus-marker.offline { background: #9E9E9E; }
            
            @keyframes busMarkerPulse {
                0% { box-shadow: 0 2px 8px rgba(0,0,0,0.3); }
                50% { box-shadow: 0 4px 16px rgba(0,0,0,0.5); }
                100% { box-shadow: 0 2px 8px rgba(0,0,0,0.3); }
            }
            
            .leaflet-popup-content {
                margin: 8px 12px;
                line-height: 1.4;
            }
            
            .leaflet-popup-content h4 {
                margin: 0 0 8px 0;
                color: #333;
            }
        `;
        document.head.appendChild(style);
    }

    initializeFallbackMap() {
        const mapElement = document.getElementById('map');
        mapElement.innerHTML = `
            <div style="
                width: 100%;
                height: 100%;
                background: linear-gradient(45deg, #e3f2fd 25%, transparent 25%), 
                           linear-gradient(-45deg, #e3f2fd 25%, transparent 25%), 
                           linear-gradient(45deg, transparent 75%, #e3f2fd 75%), 
                           linear-gradient(-45deg, transparent 75%, #e3f2fd 75%);
                background-size: 20px 20px;
                background-position: 0 0, 0 10px, 10px -10px, -10px 0px;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                color: #666;
                position: relative;
                overflow: hidden;
            ">
                <div style="background: white; padding: 20px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); text-align: center; margin-bottom: 20px;">
                    <h3 style="margin: 0 0 10px 0; color: #333;">🗺️ Interactive Map</h3>
                    <p style="margin: 0; font-size: 14px;">Showing bus locations in San Francisco area</p>
                </div>
                <div id="fallback-buses" style="position: absolute; width: 100%; height: 100%;"></div>
            </div>
        `;
        
        this.userLocation = { lat: 37.7749, lng: -122.4194 }; // San Francisco
        this.createFallbackBusMarkers();
        this.startRealTimeTracking();
    }

    createFallbackBusMarkers() {
        const busContainer = document.getElementById('fallback-buses');
        if (!busContainer) return;

        // Sample bus positions
        const buses = [
            { id: 'bus-101', lat: 37.7749, lng: -122.4194, route: '101', status: 'active' },
            { id: 'bus-205', lat: 37.7849, lng: -122.4094, route: '205', status: 'active' },
            { id: 'bus-350', lat: 37.7649, lng: -122.4294, route: '350', status: 'delayed' }
        ];

        buses.forEach((bus, index) => {
            const busMarker = document.createElement('div');
            busMarker.innerHTML = `
                <div style="
                    position: absolute;
                    left: ${30 + index * 120}px;
                    top: ${50 + index * 80}px;
                    background: ${bus.status === 'active' ? '#4CAF50' : '#FF9800'};
                    color: white;
                    padding: 8px 12px;
                    border-radius: 20px;
                    font-size: 12px;
                    font-weight: bold;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                    cursor: pointer;
                    animation: pulse 2s infinite;
                " title="Bus ${bus.route} - ${bus.status}">
                    🚌 ${bus.route}
                </div>
            `;
            busContainer.appendChild(busMarker);
        });

        // Add CSS animation
        const style = document.createElement('style');
        style.textContent = `
            @keyframes pulse {
                0% { transform: scale(1); }
                50% { transform: scale(1.1); }
                100% { transform: scale(1); }
            }
        `;
        document.head.appendChild(style);
    }

    async getUserLocation() {
        return new Promise((resolve, reject) => {
            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(
                    (position) => {
                        this.userLocation = {
                            lat: position.coords.latitude,
                            lng: position.coords.longitude
                        };
                        resolve(this.userLocation);
                    },
                    (error) => {
                        console.error('Geolocation error:', error);
                        // Default to a central location if geolocation fails
                        this.userLocation = { lat: 28.6139, lng: 77.2090 }; // Delhi
                        resolve(this.userLocation);
                    },
                    { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
                );
            } else {
                this.userLocation = { lat: 28.6139, lng: 77.2090 }; // Delhi
                resolve(this.userLocation);
            }
        });
    }

    startRealTimeTracking() {
        // Listen for real-time bus updates from Firestore
        this.db.collection('buses')
            .where('status', '==', 'active')
            .onSnapshot((snapshot) => {
                snapshot.docChanges().forEach((change) => {
                    const busData = { id: change.doc.id, ...change.doc.data() };
                    
                    if (change.type === 'added' || change.type === 'modified') {
                        this.updateBusMarker(busData);
                    } else if (change.type === 'removed') {
                        this.removeBusMarker(change.doc.id);
                    }
                });
                
                this.updateNearbyBusList();
            });

        // Update user location periodically
        this.trackingInterval = setInterval(() => {
            this.updateUserLocation();
        }, 30000); // Update every 30 seconds
    }

    updateBusMarker(busData) {
        if (!this.map) return;
        
        const busId = busData.id;
        const position = [busData.location.latitude, busData.location.longitude];

        // Remove existing marker if it exists
        if (this.busMarkers.has(busId)) {
            this.map.removeLayer(this.busMarkers.get(busId));
        }

        // Get bus status for styling
        const loadPercentage = (busData.current_load / busData.capacity) * 100;
        const status = this.getBusStatus(busData);
        
        // Create Leaflet marker with custom icon
        const marker = L.marker(position, {
            icon: L.divIcon({
                className: `bus-marker ${status}`,
                html: `🚌`,
                iconSize: [30, 30],
                iconAnchor: [15, 15]
            })
        }).addTo(this.map);

        // Create popup content
        const popupContent = this.getBusInfoContent(busData);
        marker.bindPopup(popupContent);

        // Store marker
        this.busMarkers.set(busId, marker);
    }

    getBusStatus(busData) {
        const loadPercentage = (busData.current_load / busData.capacity) * 100;
        
        if (busData.status === 'offline') return 'offline';
        if (loadPercentage >= 90) return 'delayed';
        return 'active';
    }

    getBusIcon(currentLoad, capacity) {
        const loadPercentage = (currentLoad / capacity) * 100;
        
        if (loadPercentage < 50) {
            return 'https://maps.google.com/mapfiles/ms/icons/green-dot.png'; // Low load
        } else if (loadPercentage < 80) {
            return 'https://maps.google.com/mapfiles/ms/icons/yellow-dot.png'; // Medium load
        } else {
            return 'https://maps.google.com/mapfiles/ms/icons/red-dot.png'; // High load
        }
    }

    getBusInfoContent(busData) {
        const loadPercentage = Math.round((busData.current_load / busData.capacity) * 100);
        return `
            <div style="padding: 10px; max-width: 250px;">
                <h3 style="margin: 0 0 10px 0; color: #1976D2;">Route ${busData.route_id}</h3>
                <div style="margin-bottom: 8px;">
                    <strong>Status:</strong> ${busData.status}
                </div>
                <div style="margin-bottom: 8px;">
                    <strong>Speed:</strong> ${busData.speed} km/h
                </div>
                <div style="margin-bottom: 8px;">
                    <strong>Occupancy:</strong> ${loadPercentage}% (${busData.current_load}/${busData.capacity})
                </div>
                <div style="font-size: 0.9em; color: #666;">
                    Last updated: ${new Date(busData.last_updated.seconds * 1000).toLocaleTimeString()}
                </div>
            </div>
        `;
    }

    async updateNearbyBusList() {
        const busList = document.getElementById('busList');
        
        try {
            // Get all active buses from Firestore
            const snapshot = await this.db.collection('buses').where('status', '==', 'active').get();
            const buses = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            
            if (buses.length === 0) {
                busList.innerHTML = `
                    <div style="text-align: center; padding: 20px; color: #666;">
                        <p>🚌 No active buses found</p>
                        <p style="font-size: 12px;">Make sure sample data is loaded</p>
                    </div>
                `;
                return;
            }

            busList.innerHTML = buses.map(bus => `
                <div class="bus-item" onclick="if(busTracker) busTracker.focusOnBus('${bus.id}')" style="
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 12px;
                    margin: 8px 0;
                    background: white;
                    border-radius: 8px;
                    box-shadow: 0 2px 4px rgba(0,0,0,0.1);
                    cursor: pointer;
                    transition: transform 0.2s;
                " onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform='translateY(0)'">
                    <div class="bus-info">
                        <h4 style="margin: 0; color: #333;">🚌 Route ${bus.route_id || 'Unknown'}</h4>
                        <div class="bus-status" style="font-size: 12px; color: #666; margin-top: 4px;">
                            ${Math.round(((bus.current_load || 0) / (bus.capacity || 50)) * 100)}% full • 
                            ${bus.speed || 0} km/h • License: ${bus.license_plate || 'N/A'}
                        </div>
                    </div>
                    <div class="bus-load-indicator" style="
                        width: 24px; 
                        height: 24px; 
                        border-radius: 50%; 
                        background: ${this.getLoadColor(bus.current_load || 0, bus.capacity || 50)};
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        color: white;
                        font-size: 10px;
                        font-weight: bold;
                    ">
                        ${Math.round(((bus.current_load || 0) / (bus.capacity || 50)) * 100)}%
                    </div>
                </div>
            `).join('');
        } catch (error) {
            console.error('Error loading buses:', error);
            busList.innerHTML = `
                <div style="text-align: center; padding: 20px; color: #f44336;">
                    <p>❌ Error loading bus data</p>
                    <p style="font-size: 12px;">Check console for details</p>
                </div>
            `;
        }
    }

    async getNearbyBuses(location, radiusMeters) {
        // Using Firestore geoqueries (requires geofire library in production)
        const buses = [];
        const busSnapshot = await this.db.collection('buses')
            .where('status', '==', 'active')
            .get();

        busSnapshot.forEach(doc => {
            const bus = { id: doc.id, ...doc.data() };
            const busLocation = {
                lat: bus.location.latitude,
                lng: bus.location.longitude
            };
            
            const distance = this.calculateDistance(location, busLocation);
            if (distance <= radiusMeters) {
                bus.distance = distance;
                buses.push(bus);
            }
        });

        return buses.sort((a, b) => a.distance - b.distance);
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

        return Math.round(R * c);
    }

    getLoadColor(currentLoad, capacity) {
        const percentage = (currentLoad / capacity) * 100;
        if (percentage < 50) return '#4CAF50';
        if (percentage < 80) return '#FF9800';
        return '#F44336';
    }

    focusOnBus(busId) {
        if (this.busMarkers.has(busId)) {
            const marker = this.busMarkers.get(busId);
            this.map.setView(marker.getLatLng(), 17);
            
            // Open popup
            marker.openPopup();
        }
    }

    updateUserLocation() {
        navigator.geolocation.getCurrentPosition((position) => {
            this.userLocation = {
                lat: position.coords.latitude,
                lng: position.coords.longitude
            };
        });
    }

    getMapStyles() {
        return [
            {
                featureType: 'transit',
                elementType: 'geometry',
                stylers: [{ color: '#2196F3' }]
            },
            {
                featureType: 'transit.station',
                elementType: 'all',
                stylers: [{ visibility: 'on' }]
            }
        ];
    }

    removeBusMarker(busId) {
        if (this.busMarkers.has(busId)) {
            this.map.removeLayer(this.busMarkers.get(busId));
            this.busMarkers.delete(busId);
        }
    }

    stopTracking() {
        if (this.trackingInterval) {
            clearInterval(this.trackingInterval);
        }
    }
}

// Global variable to store the instance
let busTracker = null;

// Global function to initialize map
function initializeMap() {
    try {
        console.log('🚀 Creating BusTracker instance...');
        busTracker = new BusTracker();
        busTracker.initializeMap();
    } catch (error) {
        console.error('❌ Failed to create BusTracker:', error);
        throw error;
    }
}

// Global function to start tracking
function startBusTracking() {
    if (!busTracker) {
        console.error('❌ BusTracker not initialized yet');
        return;
    }
    
    // Map initialization handles tracking start
    document.getElementById('locateBtn').addEventListener('click', () => {
        if (busTracker.userLocation && busTracker.map) {
            busTracker.map.setView([busTracker.userLocation.lat, busTracker.userLocation.lng], 15);
        }
    });

    document.getElementById('refreshBtn').addEventListener('click', () => {
        busTracker.updateNearbyBusList();
        showNotification('Refreshed bus locations', 'success');
    });
}

function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    
    document.getElementById('notifications').appendChild(notification);
    
    setTimeout(() => {
        notification.remove();
    }, 3000);
}
