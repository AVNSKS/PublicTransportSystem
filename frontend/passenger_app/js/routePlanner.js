class RoutePlanner {
    constructor() {
        this.db = firebase.firestore();
        this.directionsService = null;
        this.directionsRenderer = null;
        this.routeCache = new Map();
    }

    initializeRoutePlanner() {
        try {
            // Initialize with Leaflet (no API key needed)
            this.routeLayer = null; // Will hold the route polyline
            
            // Setup search functionality
            this.setupSearchHandlers();
            this.loadSampleRoutes();
            
            console.log('✅ Route planner initialized with Leaflet');
        } catch (error) {
            console.error('Error initializing route planner:', error);
            this.setupSearchHandlers();
            this.loadSampleRoutes();
        }
    }

    drawRoute(startCoords, endCoords) {
        if (!busTracker || !busTracker.map) return;
        
        // Remove existing route
        if (this.routeLayer) {
            busTracker.map.removeLayer(this.routeLayer);
        }
        
        // Create a simple straight line route (in production, use routing service)
        this.routeLayer = L.polyline([startCoords, endCoords], {
            color: '#2196F3',
            weight: 6,
            opacity: 0.8
        }).addTo(busTracker.map);
        
        // Fit map to show the route
        busTracker.map.fitBounds(this.routeLayer.getBounds());
    }

    loadSampleRoutes() {
        // Display sample route information
        const routeDetails = document.getElementById('routeDetails');
        routeDetails.innerHTML = `
            <div style="padding: 15px; background: #f5f5f5; border-radius: 8px; margin: 10px 0;">
                <h4 style="margin: 0 0 10px 0; color: #333;">🗺️ Available Routes</h4>
                <div style="display: flex; flex-direction: column; gap: 8px;">
                    <div style="background: white; padding: 10px; border-radius: 5px; border-left: 4px solid #FF5722;">
                        <strong>Route 101</strong> - Downtown to Airport<br>
                        <small style="color: #666;">Next bus: 5 minutes</small>
                    </div>
                    <div style="background: white; padding: 10px; border-radius: 5px; border-left: 4px solid #2196F3;">
                        <strong>Route 205</strong> - University to Mall<br>
                        <small style="color: #666;">Next bus: 8 minutes</small>
                    </div>
                    <div style="background: white; padding: 10px; border-radius: 5px; border-left: 4px solid #4CAF50;">
                        <strong>Route 350</strong> - Residential Loop<br>
                        <small style="color: #666;">Next bus: 12 minutes</small>
                    </div>
                </div>
            </div>
        `;
    }

    setupSearchHandlers() {
        const searchBtn = document.getElementById('searchBtn');
        const boardingInput = document.getElementById('boardingInput');
        const dropoffInput = document.getElementById('dropoffInput');
        
        searchBtn.addEventListener('click', () => {
            this.planRoute();
        });
        
        boardingInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.planRoute();
            }
        });
        
        dropoffInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.planRoute();
            }
        });
    }

    setupLocationSuggestions() {
        // Add Mumbai railway station suggestions
        const boardingInput = document.getElementById('boardingInput');
        const dropoffInput = document.getElementById('dropoffInput');
        
        // Mumbai railway stations for suggestions
        const stationNames = [
            'CSMT', 'Churchgate', 'Dadar', 'Bandra', 'Andheri', 'Borivali',
            'Thane', 'Kalyan', 'Kurla', 'Vashi', 'Panvel', 'Marine Lines',
            'Charni Road', 'Ghatkopar', 'Vasai Road', 'Dahanu Road', 'Belapur'
        ];
        
        // Update placeholders with realistic Mumbai locations
        boardingInput.placeholder = 'e.g., CSMT, Dadar, Andheri...';
        dropoffInput.placeholder = 'e.g., Bandra, Thane, Borivali...';
        
        console.log('Mumbai railway stations ready for suggestions:', stationNames);
    }

    async planRoute() {
        const boardingPoint = document.getElementById('boardingInput').value.trim();
        const dropoffPoint = document.getElementById('dropoffInput').value.trim();
        
        if (!boardingPoint || !dropoffPoint) {
            showNotification('Please enter both boarding and drop-off points', 'error');
            return;
        }

        showNotification('Planning your route...', 'info');

        try {
            // Geocode the locations
            const boardingCoords = await this.geocodeLocation(boardingPoint);
            const dropoffCoords = await this.geocodeLocation(dropoffPoint);
            
            if (!boardingCoords || !dropoffCoords) {
                showNotification('Could not find one or both locations', 'error');
                return;
            }

            // Get multiple route options
            const routes = await this.calculateMultipleRoutes(
                boardingCoords,
                dropoffCoords,
                boardingPoint,
                dropoffPoint
            );

            if (routes.length > 0) {
                this.displayRouteOptions(routes);
                this.drawRoute(boardingCoords, dropoffCoords);
                showNotification('Route found!', 'success');
            } else {
                showNotification('No routes found', 'error');
            }
        } catch (error) {
            console.error('Route planning error:', error);
            showNotification('Error planning route: ' + error.message, 'error');
        }
    }

    async geocodeLocation(locationName) {
        try {
            // First, check if location matches our railway stations
            const stationMatch = await this.findMatchingStation(locationName);
            if (stationMatch) {
                return [stationMatch.location.latitude, stationMatch.location.longitude];
            }

            // Use Nominatim with Mumbai/India bias
            const mumbaiQuery = `${locationName}, Mumbai, Maharashtra, India`;
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(mumbaiQuery)}&limit=5&countrycodes=IN`);
            const data = await response.json();
            
            if (data && data.length > 0) {
                // Find the result closest to Mumbai (18.9750, 72.8258)
                const mumbaiCenter = [18.9750, 72.8258];
                let bestMatch = null;
                let minDistance = Infinity;
                
                for (const result of data) {
                    const coords = [parseFloat(result.lat), parseFloat(result.lon)];
                    const distance = this.calculateDistance(mumbaiCenter, coords);
                    
                    // Only consider locations within 200km of Mumbai
                    if (distance < 200 && distance < minDistance) {
                        minDistance = distance;
                        bestMatch = coords;
                    }
                }
                
                if (bestMatch) {
                    return bestMatch;
                }
            }
            
            // Fallback: try broader India search
            const indiaQuery = `${locationName}, India`;
            const indiaResponse = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(indiaQuery)}&limit=3&countrycodes=IN`);
            const indiaData = await indiaResponse.json();
            
            if (indiaData && indiaData.length > 0) {
                return [parseFloat(indiaData[0].lat), parseFloat(indiaData[0].lon)];
            }
            
            return null;
        } catch (error) {
            console.error('Geocoding error:', error);
            return null;
        }
    }

    async findMatchingStation(locationName) {
        try {
            // Get all stations from Firestore
            const stationsSnapshot = await this.db.collection('stops').get();
            const stations = stationsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            
            const searchTerm = locationName.toLowerCase().trim();
            
            // Exact match first
            for (const station of stations) {
                if (station.name.toLowerCase() === searchTerm || station.id.toLowerCase() === searchTerm) {
                    return station;
                }
            }
            
            // Partial match
            for (const station of stations) {
                if (station.name.toLowerCase().includes(searchTerm) || searchTerm.includes(station.name.toLowerCase())) {
                    return station;
                }
            }
            
            return null;
        } catch (error) {
            console.error('Error finding matching station:', error);
            return null;
        }
    }

    async calculateMultipleRoutes(origin, destination, originName, destinationName) {
        const routes = [];
        
        // 1. Direct bus route using our system
        const busRoute = await this.getBusRoute(origin, destination, originName, destinationName);
        if (busRoute) routes.push(busRoute);
        
        // 2. Alternative route options
        const alternativeRoute = await this.getAlternativeRoute(origin, destination, originName, destinationName);
        if (alternativeRoute) routes.push(alternativeRoute);
        
        return routes.sort((a, b) => a.totalTime - b.totalTime);
    }

    // Removed Google Maps transit route function - using OpenStreetMap alternatives

    async getBusRoute(origin, destination, originName, destinationName) {
        try {
            // Calculate distance and estimated time
            const distance = this.calculateDistance(origin, destination);
            
            // Validate reasonable distance (within Mumbai region)
            if (distance > 300) { // More than 300km is likely wrong
                console.warn('Distance too large, possibly wrong location:', distance);
                return null;
            }
            
            const estimatedTime = Math.round(distance * 2); // 2 minutes per km roughly
            
            // Find available railway routes between stations
            const availableRoutes = await this.findAvailableRailwayRoutes(originName, destinationName);
            
            return {
                type: 'railway_system',
                origin: originName,
                destination: destinationName,
                totalTime: estimatedTime,
                totalDistance: distance,
                steps: this.generateRouteSteps(availableRoutes, originName, destinationName),
                description: 'Mumbai Local Train Route',
                routes: availableRoutes
            };
            
        } catch (error) {
            console.error('Bus route calculation error:', error);
            return null;
        }
    }

    calculateDistance(point1, point2) {
        const R = 6371; // Earth's radius in km
        const dLat = (point2[0] - point1[0]) * Math.PI / 180;
        const dLon = (point2[1] - point1[1]) * Math.PI / 180;
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(point1[0] * Math.PI / 180) * Math.cos(point2[0] * Math.PI / 180) *
                Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        return Math.round(R * c * 100) / 100; // Round to 2 decimal places
    }

    async findAvailableRailwayRoutes(originName, destinationName) {
        try {
            // Get all routes from Firestore
            const routesSnapshot = await this.db.collection('routes').get();
            const routes = routesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            
            const availableRoutes = [];
            
            for (const route of routes) {
                // Check if route connects origin and destination
                const originIndex = route.stops.findIndex(stop => 
                    stop.toLowerCase().includes(originName.toLowerCase()) || 
                    originName.toLowerCase().includes(stop.toLowerCase())
                );
                const destIndex = route.stops.findIndex(stop => 
                    stop.toLowerCase().includes(destinationName.toLowerCase()) || 
                    destinationName.toLowerCase().includes(stop.toLowerCase())
                );
                
                if (originIndex !== -1 && destIndex !== -1 && originIndex !== destIndex) {
                    availableRoutes.push({
                        id: route.id,
                        name: route.name,
                        description: route.description,
                        nextTrain: `${Math.floor(Math.random() * 15) + 3} min`,
                        color: route.color || '#2196F3',
                        stops: route.stops.slice(Math.min(originIndex, destIndex), Math.max(originIndex, destIndex) + 1)
                    });
                }
            }
            
            return availableRoutes.length > 0 ? availableRoutes : [
                { id: 'route-west-1', name: 'Western Line', nextTrain: '8 min', color: '#FF5722' }
            ];
        } catch (error) {
            console.error('Error finding railway routes:', error);
            return [
                { id: 'route-west-1', name: 'Western Line', nextTrain: '8 min', color: '#FF5722' }
            ];
        }
    }

    generateRouteSteps(routes, origin, destination) {
        const steps = [];
        
        steps.push({
            instruction: `🚶‍♂️ Walk to ${origin} station`,
            duration: '3-5 min',
            type: 'walking'
        });
        
        if (routes.length > 0) {
            routes.forEach(route => {
                const stopsText = route.stops ? ` (${route.stops.length - 1} stops)` : '';
                steps.push({
                    instruction: `� Take ${route.name}${stopsText}`,
                    duration: `Next train: ${route.nextTrain || route.nextBus}`,
                    type: 'train',
                    routeColor: route.color
                });
            });
        }
        
        steps.push({
            instruction: `🚶‍♂️ Walk from ${destination} station`,
            duration: '2-4 min',
            type: 'walking'
        });
        
        return steps;
    }

    async getAlternativeRoute(origin, destination, originName, destinationName) {
        const distance = this.calculateDistance(origin, destination);
        const walkingTime = Math.round(distance * 12); // 12 minutes per km walking
        
        return {
            type: 'walking',
            origin: originName,
            destination: destinationName,
            totalTime: walkingTime,
            totalDistance: distance,
            steps: [{
                instruction: `🚶‍♂️ Walk directly from ${originName} to ${destinationName}`,
                duration: `${walkingTime} min`,
                type: 'walking'
            }],
            description: 'Walking Route'
        };
    }

    async findOptimalBusPath(startStops, endStops) {
        // Simplified A* algorithm implementation
        const routes = await this.getAllBusRoutes();
        const graph = this.buildRouteGraph(routes);
        
        // Find shortest path using modified Dijkstra's algorithm
        let shortestPath = null;
        let minTime = Infinity;
        
        for (const startStop of startStops) {
            for (const endStop of endStops) {
                const path = this.dijkstraPath(graph, startStop.id, endStop.id);
                if (path && path.totalTime < minTime) {
                    shortestPath = path;
                    minTime = path.totalTime;
                }
            }
        }
        
        return shortestPath;
    }

    dijkstraPath(graph, startId, endId) {
        const distances = new Map();
        const previous = new Map();
        const unvisited = new Set();
        
        // Initialize distances
        for (const nodeId of Object.keys(graph)) {
            distances.set(nodeId, nodeId === startId ? 0 : Infinity);
            unvisited.add(nodeId);
        }
        
        while (unvisited.size > 0) {
            // Get node with minimum distance
            let currentNode = null;
            let minDistance = Infinity;
            
            for (const nodeId of unvisited) {
                if (distances.get(nodeId) < minDistance) {
                    minDistance = distances.get(nodeId);
                    currentNode = nodeId;
                }
            }
            
            if (!currentNode || minDistance === Infinity) break;
            
            unvisited.delete(currentNode);
            
            if (currentNode === endId) {
                // Reconstruct path
                return this.reconstructPath(previous, startId, endId, distances.get(endId));
            }
            
            // Check neighbors
            const neighbors = graph[currentNode] || [];
            for (const neighbor of neighbors) {
                if (unvisited.has(neighbor.stopId)) {
                    const newDistance = distances.get(currentNode) + neighbor.travelTime;
                    if (newDistance < distances.get(neighbor.stopId)) {
                        distances.set(neighbor.stopId, newDistance);
                        previous.set(neighbor.stopId, {
                            from: currentNode,
                            routeId: neighbor.routeId,
                            travelTime: neighbor.travelTime
                        });
                    }
                }
            }
        }
        
        return null; // No path found
    }

    reconstructPath(previous, startId, endId, totalTime) {
        const path = [];
        let currentId = endId;
        
        while (currentId && currentId !== startId) {
            const prev = previous.get(currentId);
            if (prev) {
                path.unshift({
                    from: prev.from,
                    to: currentId,
                    routeId: prev.routeId,
                    travelTime: prev.travelTime
                });
                currentId = prev.from;
            } else {
                break;
            }
        }
        
        return {
            steps: path,
            estimatedTime: totalTime,
            totalDistance: this.calculatePathDistance(path)
        };
    }

    async getHybridRoute(origin, destination) {
        // Combination of walking and public transport
        return new Promise((resolve) => {
            this.directionsService.route({
                origin: origin,
                destination: destination,
                travelMode: google.maps.TravelMode.TRANSIT,
                transitOptions: {
                    departureTime: new Date(),
                    modes: ['BUS'],
                    routingPreference: google.maps.TransitRoutePreference.LESS_WALKING
                }
            }, (result, status) => {
                if (status === google.maps.DirectionsStatus.OK) {
                    const route = result.routes[0];
                    resolve({
                        type: 'hybrid',
                        route: result,
                        totalTime: route.legs[0].duration.value,
                        totalDistance: route.legs[0].distance.value,
                        steps: this.parseTransitSteps(route.legs[0].steps),
                        description: 'Walk + Transit Route'
                    });
                } else {
                    resolve(null);
                }
            });
        });
    }

    async getNearbyBusStops(location, radiusMeters) {
        const stops = [];
        
        try {
            const snapshot = await this.db.collection('stops').get();
            
            snapshot.forEach(doc => {
                const stop = { id: doc.id, ...doc.data() };
                const stopLocation = {
                    lat: stop.location.latitude,
                    lng: stop.location.longitude
                };
                
                const distance = busTracker.calculateDistance(location, stopLocation);
                if (distance <= radiusMeters) {
                    stop.distance = distance;
                    stops.push(stop);
                }
            });
        } catch (error) {
            console.error('Error fetching bus stops:', error);
        }
        
        return stops.sort((a, b) => a.distance - b.distance);
    }

    async getAllBusRoutes() {
        const snapshot = await this.db.collection('routes').get();
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    }

    buildRouteGraph(routes) {
        const graph = {};
        
        for (const route of routes) {
            const stops = route.stops || [];
            
            for (let i = 0; i < stops.length - 1; i++) {
                const currentStop = stops[i];
                const nextStop = stops[i + 1];
                
                if (!graph[currentStop]) {
                    graph[currentStop] = [];
                }
                
                // Estimate travel time between consecutive stops
                const travelTime = this.estimateTravelTime(route, i);
                
                graph[currentStop].push({
                    stopId: nextStop,
                    routeId: route.id,
                    travelTime: travelTime
                });
            }
        }
        
        return graph;
    }

    estimateTravelTime(route, stopIndex) {
        // Simple estimation: 2-3 minutes between stops
        const baseTime = 2.5; // minutes
        const trafficFactor = this.getTrafficFactor();
        return Math.round(baseTime * trafficFactor);
    }

    getTrafficFactor() {
        const hour = new Date().getHours();
        if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
            return 1.5; // Peak hours
        } else if (hour >= 22 || hour <= 6) {
            return 0.8; // Off-peak
        }
        return 1.0; // Normal
    }

    calculatePathDistance(path) {
        // Simplified distance calculation
        return path.reduce((total, step) => total + (step.distance || 1000), 0);
    }

    parseTransitSteps(steps) {
        return steps.map(step => ({
            instruction: step.instructions,
            distance: step.distance.text,
            duration: step.duration.text,
            travelMode: step.travel_mode
        }));
    }

    displayRouteOptions(routes) {
        const routeDetails = document.getElementById('routeDetails');
        this.currentRoutes = routes;
        
        routeDetails.innerHTML = `
            <div style="padding: 15px; background: #f8f9fa; border-radius: 8px; margin: 10px 0;">
                <h4 style="margin: 0 0 15px 0; color: #333;">🗺️ Route Options</h4>
                ${routes.map((route, index) => `
                    <div class="route-option" style="
                        background: white;
                        padding: 15px;
                        border-radius: 8px;
                        margin-bottom: 10px;
                        border: 2px solid ${index === 0 ? '#2196F3' : '#e0e0e0'};
                        cursor: pointer;
                        transition: all 0.3s ease;
                    " onclick="routePlanner.selectRoute(${index})">
                        <div style="display: flex; justify-content: between; align-items: center; margin-bottom: 10px;">
                            <h5 style="margin: 0; color: #333;">${route.description}</h5>
                            <span style="
                                background: ${route.type === 'railway_system' ? '#4CAF50' : route.type === 'bus_system' ? '#2196F3' : '#FF9800'};
                                color: white;
                                padding: 4px 8px;
                                border-radius: 12px;
                                font-size: 12px;
                                font-weight: bold;
                            ">${route.type === 'railway_system' ? 'TRAIN' : route.type === 'bus_system' ? 'BUS' : 'WALK'}</span>
                        </div>
                        <div style="display: flex; gap: 15px; margin-bottom: 10px; color: #666;">
                            <span>⏱️ ${route.totalTime} min</span>
                            <span>📍 ${route.totalDistance} km</span>
                            <span>📍 ${route.origin} → ${route.destination}</span>
                        </div>
                        <div style="margin-top: 10px;">
                            ${route.steps ? route.steps.map(step => `
                                <div style="
                                    display: flex;
                                    align-items: center;
                                    padding: 5px 0;
                                    font-size: 14px;
                                    color: #555;
                                    ${step.routeColor ? `border-left: 3px solid ${step.routeColor}; padding-left: 10px;` : ''}
                                ">
                                    ${step.instruction}
                                    <span style="margin-left: auto; color: #888; font-size: 12px;">
                                        ${step.duration}
                                    </span>
                                </div>
                            `).join('') : ''}
                        </div>
                        <div style="margin-top: 15px;">
                            <button onclick="bookingManager.bookTicket(routePlanner.currentRoutes[${index}])" 
                                    style="
                                        background: linear-gradient(135deg, #FF4081 0%, #E91E63 100%);
                                        color: white;
                                        border: none;
                                        padding: 10px 20px;
                                        border-radius: 20px;
                                        font-weight: 600;
                                        cursor: pointer;
                                        transition: all 0.3s ease;
                                        width: 100%;
                                    "
                                    onmouseover="this.style.transform='translateY(-2px)'"
                                    onmouseout="this.style.transform='translateY(0px)'">
                                🎫 Book Ticket
                            </button>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
        
        // Auto-select best route
        if (routes.length > 0) {
            this.selectRoute(0);
        }
    }

    selectRoute(routeIndex) {
        const route = this.currentRoutes[routeIndex];
        
        if (route.route) {
            // Google Directions route
            this.directionsRenderer.setDirections(route.route);
        } else if (route.path) {
            // Custom bus route - draw on map
            this.drawCustomRoute(route.path);
        }
        
        // Update UI
        document.querySelectorAll('.route-option').forEach((el, i) => {
            el.classList.toggle('selected', i === routeIndex);
        });
        
        showNotification(`Selected ${route.description}`, 'success');
    }

    drawCustomRoute(path) {
        // Draw custom route on map (simplified implementation)
        console.log('Drawing custom bus route:', path);
        // In production, you would draw polylines on the map
    }
}

// Global variable for route planner
let routePlanner = null;

// Global function to initialize route planner
function initializeRoutePlanner() {
    try {
        routePlanner = new RoutePlanner();
        routePlanner.initializeRoutePlanner();
        routePlanner.currentRoutes = [];
    } catch (error) {
        console.error('❌ Failed to initialize route planner:', error);
    }
}
