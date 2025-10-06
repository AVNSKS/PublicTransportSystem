// ====================================================================
// MULTI-MODAL TRANSPORTATION ROUTING SYSTEM
// Supports: Bus, Train, Metro, Walking
// Algorithm: Dijkstra's with weighted graphs
// ====================================================================

// ====================================================================
// 1. HAVERSINE DISTANCE CALCULATION (GPS-based)
// ====================================================================
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Earth's radius in kilometers
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * 
              Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    const distance = R * c;
    
    return distance; // Returns distance in kilometers
}

// ====================================================================
// 2. TRANSPORT MODE CONFIGURATIONS
// ====================================================================
const TRANSPORT_MODES = {
    BUS: {
        name: 'Bus',
        icon: '🚌',
        avgSpeed: 20, // km/h (Mumbai traffic)
        costPerKm: 2, // ₹ per km
        waitTime: 10, // average wait in minutes
        color: '#FF6B6B',
        comfort: 6 // out of 10
    },
    TRAIN: {
        name: 'Local Train',
        icon: '🚆',
        avgSpeed: 40, // km/h
        costPerKm: 0.5, // ₹ per km (very cheap)
        waitTime: 5, // frequent trains
        color: '#4ECDC4',
        comfort: 5 // crowded
    },
    METRO: {
        name: 'Metro',
        icon: '🚇',
        avgSpeed: 35, // km/h
        costPerKm: 1.5, // ₹ per km
        waitTime: 7,
        color: '#95E1D3',
        comfort: 9 // AC, comfortable
    },
    WALK: {
        name: 'Walk',
        icon: '🚶',
        avgSpeed: 5, // km/h
        costPerKm: 0, // free
        waitTime: 0,
        maxDistance: 1.5, // won't walk more than 1.5km
        color: '#F38181',
        comfort: 7
    }
};

// ====================================================================
// 3. MUMBAI LOCATION DATA (Real GPS Coordinates)
// ====================================================================
const MUMBAI_LOCATIONS = {
    // Western Line Train Stations
    'Churchgate': { 
        lat: 18.9322, lng: 72.8264, 
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Churchgate Station',
        zone: 'South Mumbai'
    },
    'Marine Lines': { 
        lat: 18.9449, lng: 72.8234,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Marine Lines Station',
        zone: 'South Mumbai'
    },
    'Charni Road': { 
        lat: 18.9520, lng: 72.8197,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Charni Road Station',
        zone: 'South Mumbai'
    },
    'Grant Road': { 
        lat: 18.9629, lng: 72.8148,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Grant Road Station',
        zone: 'South Mumbai'
    },
    'Mumbai Central': { 
        lat: 18.9685, lng: 72.8195,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Mumbai Central Station',
        zone: 'South Mumbai'
    },
    'Mahalaxmi': { 
        lat: 18.9827, lng: 72.8223,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Mahalaxmi Station',
        zone: 'Central'
    },
    'Lower Parel': { 
        lat: 18.9988, lng: 72.8305,
        type: 'train_station',
        modes: ['train', 'bus', 'metro', 'walk'],
        name: 'Lower Parel Station',
        zone: 'Central'
    },
    'Prabhadevi': { 
        lat: 19.0152, lng: 72.8301,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Prabhadevi Station',
        zone: 'Central'
    },
    'Dadar': { 
        lat: 19.0176, lng: 72.8432,
        type: 'major_junction',
        modes: ['train', 'bus', 'metro', 'walk'],
        name: 'Dadar Junction',
        zone: 'Central'
    },
    'Matunga': { 
        lat: 19.0260, lng: 72.8465,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Matunga Station',
        zone: 'Central'
    },
    'Mahim': { 
        lat: 19.0411, lng: 72.8409,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Mahim Junction',
        zone: 'Central'
    },
    'Bandra': { 
        lat: 19.0544, lng: 72.8402,
        type: 'major_junction',
        modes: ['train', 'bus', 'metro', 'walk'],
        name: 'Bandra Station',
        zone: 'Western Suburbs'
    },
    'Khar Road': { 
        lat: 19.0705, lng: 72.8376,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Khar Road Station',
        zone: 'Western Suburbs'
    },
    'Santacruz': { 
        lat: 19.0812, lng: 72.8380,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Santacruz Station',
        zone: 'Western Suburbs'
    },
    'Vile Parle': { 
        lat: 19.0990, lng: 72.8448,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Vile Parle Station',
        zone: 'Western Suburbs'
    },
    'Andheri': { 
        lat: 19.1136, lng: 72.8697,
        type: 'major_junction',
        modes: ['train', 'bus', 'metro', 'walk'],
        name: 'Andheri Station',
        zone: 'Western Suburbs'
    },
    'Jogeshwari': { 
        lat: 19.1353, lng: 72.8515,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Jogeshwari Station',
        zone: 'Western Suburbs'
    },
    'Goregaon': { 
        lat: 19.1646, lng: 72.8493,
        type: 'train_station',
        modes: ['train', 'bus', 'walk'],
        name: 'Goregaon Station',
        zone: 'Western Suburbs'
    },
    
    // Bus Stops / Residential Areas
    'Lokhandwala': { 
        lat: 19.1389, lng: 72.8365,
        type: 'residential',
        modes: ['bus', 'walk'],
        name: 'Lokhandwala Complex',
        zone: 'Western Suburbs'
    },
    'Bandra West': { 
        lat: 19.0596, lng: 72.8295,
        type: 'residential',
        modes: ['bus', 'walk'],
        name: 'Bandra West',
        zone: 'Western Suburbs'
    },
    'Worli': { 
        lat: 19.0176, lng: 72.8181,
        type: 'residential',
        modes: ['bus', 'walk'],
        name: 'Worli Sea Face',
        zone: 'South Mumbai'
    },
    'Colaba': { 
        lat: 18.9067, lng: 72.8147,
        type: 'residential',
        modes: ['bus', 'walk'],
        name: 'Colaba Causeway',
        zone: 'South Mumbai'
    },
    'Juhu': { 
        lat: 19.1075, lng: 72.8263,
        type: 'residential',
        modes: ['bus', 'walk'],
        name: 'Juhu Beach',
        zone: 'Western Suburbs'
    },
    'Powai': { 
        lat: 19.1176, lng: 72.9060,
        type: 'residential',
        modes: ['bus', 'walk'],
        name: 'Powai Lake',
        zone: 'Eastern Suburbs'
    },
    'BKC': { 
        lat: 19.0653, lng: 72.8687,
        type: 'business',
        modes: ['bus', 'metro', 'walk'],
        name: 'Bandra Kurla Complex',
        zone: 'Central'
    }
};

// ====================================================================
// 4. WEIGHTED MULTI-MODAL GRAPH
// ====================================================================
class WeightedMultiModalGraph {
    constructor() {
        this.edges = new Map(); // Store all connections
        this.locations = MUMBAI_LOCATIONS;
    }
    
    // Add weighted edge between two locations
    addEdge(from, to, mode, customDistance = null) {
        const fromLoc = this.locations[from];
        const toLoc = this.locations[to];
        
        if (!fromLoc || !toLoc) {
            console.error(`Location not found: ${from} or ${to}`);
            return;
        }
        
        // Calculate distance using GPS coordinates
        const distance = customDistance || calculateDistance(
            fromLoc.lat, fromLoc.lng,
            toLoc.lat, toLoc.lng
        );
        
        const modeConfig = TRANSPORT_MODES[mode];
        
        // Calculate time, cost, and weight
        const travelTime = (distance / modeConfig.avgSpeed) * 60; // minutes
        const cost = distance * modeConfig.costPerKm; // rupees
        const totalTime = travelTime + modeConfig.waitTime;
        
        const edge = {
            from,
            to,
            mode,
            distance: parseFloat(distance.toFixed(2)),
            travelTime: parseFloat(travelTime.toFixed(1)),
            waitTime: modeConfig.waitTime,
            totalTime: parseFloat(totalTime.toFixed(1)),
            cost: parseFloat(cost.toFixed(2)),
            comfort: modeConfig.comfort,
            modeIcon: modeConfig.icon,
            modeName: modeConfig.name
        };
        
        // Store bidirectional edges
        if (!this.edges.has(from)) {
            this.edges.set(from, []);
        }
        this.edges.get(from).push(edge);
        
        // Add reverse edge (bidirectional)
        const reverseEdge = { ...edge, from: to, to: from };
        if (!this.edges.has(to)) {
            this.edges.set(to, []);
        }
        this.edges.get(to).push(reverseEdge);
    }
    
    // Get all outgoing edges from a location
    getEdges(location) {
        return this.edges.get(location) || [];
    }
    
    // Get all locations
    getAllLocations() {
        return Object.keys(this.locations);
    }
    
    // Get location details
    getLocation(locationName) {
        return this.locations[locationName];
    }
}

// ====================================================================
// 5. BUILD MUMBAI TRANSPORT NETWORK
// ====================================================================
function buildMumbaiNetwork() {
    const graph = new WeightedMultiModalGraph();
    
    // ============== TRAIN ROUTES (Western Line) ==============
    const westernLine = [
        'Churchgate', 'Marine Lines', 'Charni Road', 'Grant Road',
        'Mumbai Central', 'Mahalaxmi', 'Lower Parel', 'Prabhadevi',
        'Dadar', 'Matunga', 'Mahim', 'Bandra', 'Khar Road',
        'Santacruz', 'Vile Parle', 'Andheri', 'Jogeshwari', 'Goregaon'
    ];
    
    for (let i = 0; i < westernLine.length - 1; i++) {
        graph.addEdge(westernLine[i], westernLine[i + 1], 'TRAIN');
    }
    
    // ============== BUS ROUTES ==============
    // Route 1: Lokhandwala to Andheri
    graph.addEdge('Lokhandwala', 'Andheri', 'BUS');
    
    // Route 2: Lokhandwala to Jogeshwari (alternative)
    graph.addEdge('Lokhandwala', 'Jogeshwari', 'BUS');
    
    // Route 3: Bandra West to Bandra Station
    graph.addEdge('Bandra West', 'Bandra', 'BUS');
    
    // Route 4: Worli to Dadar
    graph.addEdge('Worli', 'Dadar', 'BUS');
    
    // Route 5: Worli to Lower Parel
    graph.addEdge('Worli', 'Lower Parel', 'BUS');
    
    // Route 6: Colaba to Churchgate
    graph.addEdge('Colaba', 'Churchgate', 'BUS');
    
    // Route 7: Colaba to Mumbai Central (long route)
    graph.addEdge('Colaba', 'Mumbai Central', 'BUS');
    
    // Route 8: Juhu to Vile Parle
    graph.addEdge('Juhu', 'Vile Parle', 'BUS');
    
    // Route 9: Juhu to Santacruz
    graph.addEdge('Juhu', 'Santacruz', 'BUS');
    
    // Route 10: BKC to Bandra
    graph.addEdge('BKC', 'Bandra', 'BUS');
    
    // Route 11: BKC to Kurla (via bus)
    graph.addEdge('BKC', 'Santacruz', 'BUS');
    
    // Route 12: Powai to Andheri (long route)
    graph.addEdge('Powai', 'Andheri', 'BUS');
    
    // ============== METRO ROUTES ==============
    // Metro Line 1: Ghatkopar to Versova (partial)
    graph.addEdge('Andheri', 'BKC', 'METRO');
    graph.addEdge('BKC', 'Bandra', 'METRO');
    
    // ============== WALKING CONNECTIONS ==============
    // Short walking distances
    graph.addEdge('Churchgate', 'Colaba', 'WALK');
    graph.addEdge('Bandra', 'Bandra West', 'WALK');
    graph.addEdge('Vile Parle', 'Juhu', 'WALK');
    
    return graph;
}

// ====================================================================
// 6. PRIORITY QUEUE (Min-Heap) for Dijkstra's
// ====================================================================
class PriorityQueue {
    constructor() {
        this.heap = [];
    }
    
    insert(item) {
        this.heap.push(item);
        this.bubbleUp(this.heap.length - 1);
    }
    
    bubbleUp(index) {
        while (index > 0) {
            const parentIndex = Math.floor((index - 1) / 2);
            if (this.heap[parentIndex].priority <= this.heap[index].priority) break;
            
            [this.heap[parentIndex], this.heap[index]] = 
                [this.heap[index], this.heap[parentIndex]];
            index = parentIndex;
        }
    }
    
    extractMin() {
        if (this.heap.length === 0) return null;
        if (this.heap.length === 1) return this.heap.pop();
        
        const min = this.heap[0];
        this.heap[0] = this.heap.pop();
        this.bubbleDown(0);
        return min;
    }
    
    bubbleDown(index) {
        while (true) {
            const leftChild = 2 * index + 1;
            const rightChild = 2 * index + 2;
            let smallest = index;
            
            if (leftChild < this.heap.length && 
                this.heap[leftChild].priority < this.heap[smallest].priority) {
                smallest = leftChild;
            }
            
            if (rightChild < this.heap.length && 
                this.heap[rightChild].priority < this.heap[smallest].priority) {
                smallest = rightChild;
            }
            
            if (smallest === index) break;
            
            [this.heap[index], this.heap[smallest]] = 
                [this.heap[smallest], this.heap[index]];
            index = smallest;
        }
    }
    
    isEmpty() {
        return this.heap.length === 0;
    }
}

// ====================================================================
// 7. MULTI-MODAL DIJKSTRA'S ALGORITHM
// ====================================================================
class MultiModalRoutePlanner {
    constructor(graph) {
        this.graph = graph;
    }
    
    findAllRoutes(start, end, optimizeFor = 'time') {
        const routes = [];
        
        // Find routes optimized for different criteria
        const timeRoute = this.dijkstra(start, end, 'time');
        const costRoute = this.dijkstra(start, end, 'cost');
        const distanceRoute = this.dijkstra(start, end, 'distance');
        
        if (timeRoute) routes.push({ ...timeRoute, type: 'fastest', recommended: true });
        if (costRoute && JSON.stringify(costRoute.path) !== JSON.stringify(timeRoute?.path)) {
            routes.push({ ...costRoute, type: 'cheapest', recommended: false });
        }
        if (distanceRoute && JSON.stringify(distanceRoute.path) !== JSON.stringify(timeRoute?.path)) {
            routes.push({ ...distanceRoute, type: 'shortest', recommended: false });
        }
        
        // Sort by optimization preference
        routes.sort((a, b) => {
            if (optimizeFor === 'time') return a.totalTime - b.totalTime;
            if (optimizeFor === 'cost') return a.totalCost - b.totalCost;
            if (optimizeFor === 'distance') return a.totalDistance - b.totalDistance;
            return 0;
        });
        
        // Mark first as recommended
        if (routes.length > 0) {
            routes[0].recommended = true;
        }
        
        return routes;
    }
    
    dijkstra(start, end, optimizeFor = 'time') {
        const distances = new Map();
        const previous = new Map();
        const segments = new Map(); // Store edge info
        const pq = new PriorityQueue();
        
        // Initialize
        for (const location of this.graph.getAllLocations()) {
            distances.set(location, Infinity);
        }
        distances.set(start, 0);
        
        pq.insert({ location: start, priority: 0 });
        
        while (!pq.isEmpty()) {
            const current = pq.extractMin();
            const currentLoc = current.location;
            
            if (currentLoc === end) {
                return this.reconstructPath(start, end, previous, segments, distances);
            }
            
            // Explore neighbors
            for (const edge of this.graph.getEdges(currentLoc)) {
                let weight;
                if (optimizeFor === 'time') {
                    weight = edge.totalTime;
                } else if (optimizeFor === 'cost') {
                    weight = edge.cost;
                } else if (optimizeFor === 'distance') {
                    weight = edge.distance;
                }
                
                const newDistance = distances.get(currentLoc) + weight;
                
                if (newDistance < distances.get(edge.to)) {
                    distances.set(edge.to, newDistance);
                    previous.set(edge.to, currentLoc);
                    segments.set(edge.to, edge);
                    pq.insert({ location: edge.to, priority: newDistance });
                }
            }
        }
        
        return null; // No path found
    }
    
    reconstructPath(start, end, previous, segments, distances) {
        const path = [];
        const routeSegments = [];
        let current = end;
        let totalDistance = 0;
        let totalTime = 0;
        let totalCost = 0;
        let transfers = 0;
        let lastMode = null;
        
        while (current !== start) {
            path.unshift(current);
            const segment = segments.get(current);
            if (segment) {
                routeSegments.unshift(segment);
                totalDistance += segment.distance;
                totalTime += segment.totalTime;
                totalCost += segment.cost;
                
                if (lastMode && lastMode !== segment.mode) {
                    transfers++;
                }
                lastMode = segment.mode;
            }
            current = previous.get(current);
        }
        path.unshift(start);
        
        return {
            path,
            segments: routeSegments,
            totalDistance: parseFloat(totalDistance.toFixed(2)),
            totalTime: parseFloat(totalTime.toFixed(1)),
            totalCost: parseFloat(totalCost.toFixed(2)),
            transfers,
            stops: path.length
        };
    }
}

// ====================================================================
// 8. GLOBAL INSTANCE
// ====================================================================
const mumbaiGraph = buildMumbaiNetwork();
const routePlanner = new MultiModalRoutePlanner(mumbaiGraph);

console.log('✅ Multi-Modal Routing System Initialized');
console.log(`📍 Locations loaded: ${Object.keys(MUMBAI_LOCATIONS).length}`);
console.log(`🚆 Transport modes: Bus, Train, Metro, Walk`);
