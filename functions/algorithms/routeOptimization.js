const admin = require('firebase-admin');

const db = admin.firestore();

class RouteOptimization {
    constructor() {
        this.routeCache = new Map();
        this.trafficCache = new Map();
    }

    // Main route planning function
    async planOptimalRoute(origin, destination, preferences = {}) {
        try {
            const routes = [];

            // Generate multiple route options
            const directRoute = await this.calculateDirectRoute(origin, destination);
            if (directRoute) routes.push(directRoute);

            const publicTransitRoute = await this.calculatePublicTransitRoute(origin, destination, preferences);
            if (publicTransitRoute) routes.push(publicTransitRoute);

            const multiModalRoute = await this.calculateMultiModalRoute(origin, destination, preferences);
            if (multiModalRoute) routes.push(multiModalRoute);

            // Sort routes by user preferences
            return this.rankRoutes(routes, preferences);

        } catch (error) {
            console.error('Error planning optimal route:', error);
            throw error;
        }
    }

    // Calculate direct bus route using Dijkstra's algorithm
    async calculateDirectRoute(origin, destination) {
        try {
            const graph = await this.buildTransitGraph();
            const startNode = await this.findNearestStop(origin);
            const endNode = await this.findNearestStop(destination);

            if (!startNode || !endNode) {
                return null;
            }

            const shortestPath = this.dijkstra(graph, startNode.id, endNode.id);
            
            if (!shortestPath) {
                return null;
            }

            return {
                type: 'direct_transit',
                path: shortestPath,
                total_time: shortestPath.totalTime,
                total_distance: shortestPath.totalDistance,
                transfers: shortestPath.transfers,
                cost: this.calculateRouteCost(shortestPath),
                steps: await this.generateRouteSteps(shortestPath),
                confidence: 0.9
            };

        } catch (error) {
            console.error('Error calculating direct route:', error);
            return null;
        }
    }

    // Calculate public transit route with multiple options
    async calculatePublicTransitRoute(origin, destination, preferences) {
        try {
            const routes = await this.getAllRoutes();
            const stops = await this.getAllStops();
            
            // Build route graph with real-time data
            const graph = this.buildAdvancedGraph(routes, stops);
            
            // Apply A* algorithm with heuristics
            const optimalPath = this.aStarSearch(graph, origin, destination, preferences);
            
            if (!optimalPath) {
                return null;
            }

            // Calculate additional metrics
            const routeMetrics = await this.calculateRouteMetrics(optimalPath);

            return {
                type: 'public_transit',
                path: optimalPath,
                total_time: routeMetrics.totalTime,
                total_distance: routeMetrics.totalDistance,
                transfers: routeMetrics.transfers,
                walking_distance: routeMetrics.walkingDistance,
                cost: routeMetrics.cost,
                steps: routeMetrics.steps,
                real_time_delays: routeMetrics.delays,
                confidence: routeMetrics.confidence,
                accessibility: routeMetrics.accessibility
            };

        } catch (error) {
            console.error('Error calculating public transit route:', error);
            return null;
        }
    }

    // Calculate multi-modal route (walking + transit + walking)
    async calculateMultiModalRoute(origin, destination, preferences) {
        try {
            const walkingRadius = preferences.max_walking_distance || 1000; // meters
            
            // Find accessible stops within walking distance
            const originStops = await this.findStopsWithinRadius(origin, walkingRadius);
            const destinationStops = await this.findStopsWithinRadius(destination, walkingRadius);

            if (originStops.length === 0 || destinationStops.length === 0) {
                return null;
            }

            let bestRoute = null;
            let bestScore = Infinity;

            // Try combinations of origin and destination stops
            for (const originStop of originStops) {
                for (const destStop of destinationStops) {
                    const transitRoute = await this.calculateTransitSegment(originStop, destStop);
                    
                    if (transitRoute) {
                        const walkToStop = this.calculateWalkingSegment(origin, originStop.location);
                        const walkFromStop = this.calculateWalkingSegment(destStop.location, destination);
                        
                        const totalRoute = {
                            segments: [walkToStop, transitRoute, walkFromStop],
                            totalTime: walkToStop.duration + transitRoute.duration + walkFromStop.duration,
                            totalDistance: walkToStop.distance + transitRoute.distance + walkFromStop.distance,
                            walkingDistance: walkToStop.distance + walkFromStop.distance,
                            cost: transitRoute.cost,
                            transfers: transitRoute.transfers
                        };

                        const score = this.calculateRouteScore(totalRoute, preferences);
                        if (score < bestScore) {
                            bestScore = score;
                            bestRoute = totalRoute;
                        }
                    }
                }
            }

            if (!bestRoute) {
                return null;
            }

            return {
                type: 'multi_modal',
                segments: bestRoute.segments,
                total_time: bestRoute.totalTime,
                total_distance: bestRoute.totalDistance,
                walking_distance: bestRoute.walkingDistance,
                transfers: bestRoute.transfers,
                cost: bestRoute.cost,
                steps: await this.generateMultiModalSteps(bestRoute),
                confidence: 0.85,
                score: bestScore
            };

        } catch (error) {
            console.error('Error calculating multi-modal route:', error);
            return null;
        }
    }

    // Dijkstra's algorithm implementation
    dijkstra(graph, startNode, endNode) {
        const distances = new Map();
        const previous = new Map();
        const unvisited = new Set();

        // Initialize distances
        for (const node of Object.keys(graph)) {
            distances.set(node, node === startNode ? 0 : Infinity);
            unvisited.add(node);
        }

        while (unvisited.size > 0) {
            // Find unvisited node with minimum distance
            let currentNode = null;
            let minDistance = Infinity;

            for (const node of unvisited) {
                const distance = distances.get(node);
                if (distance < minDistance) {
                    minDistance = distance;
                    currentNode = node;
                }
            }

            if (currentNode === null || minDistance === Infinity) {
                break; // No more reachable nodes
            }

            unvisited.delete(currentNode);

            if (currentNode === endNode) {
                // Found shortest path
                return this.reconstructPath(previous, startNode, endNode, distances);
            }

            // Check neighbors
            const neighbors = graph[currentNode] || [];
            for (const neighbor of neighbors) {
                if (unvisited.has(neighbor.node)) {
                    const newDistance = distances.get(currentNode) + neighbor.weight;
                    if (newDistance < distances.get(neighbor.node)) {
                        distances.set(neighbor.node, newDistance);
                        previous.set(neighbor.node, {
                            from: currentNode,
                            via: neighbor.route,
                            weight: neighbor.weight,
                            mode: neighbor.mode
                        });
                    }
                }
            }
        }

        return null; // No path found
    }

    // A* algorithm with heuristics
    aStarSearch(graph, origin, destination, preferences) {
        const openSet = new Set();
        const closedSet = new Set();
        const gScore = new Map(); // Cost from start to node
        const fScore = new Map(); // gScore + heuristic
        const cameFrom = new Map();

        const startNode = this.findBestStartNode(origin);
        const goalNode = this.findBestGoalNode(destination);

        if (!startNode || !goalNode) return null;

        openSet.add(startNode.id);
        gScore.set(startNode.id, 0);
        fScore.set(startNode.id, this.heuristic(startNode, goalNode, preferences));

        while (openSet.size > 0) {
            // Get node with lowest fScore
            let current = null;
            let lowestF = Infinity;

            for (const node of openSet) {
                const f = fScore.get(node) || Infinity;
                if (f < lowestF) {
                    lowestF = f;
                    current = node;
                }
            }

            if (current === goalNode.id) {
                // Path found
                return this.reconstructAStarPath(cameFrom, current, gScore);
            }

            openSet.delete(current);
            closedSet.add(current);

            // Examine neighbors
            const neighbors = graph[current] || [];
            for (const neighbor of neighbors) {
                if (closedSet.has(neighbor.node)) {
                    continue; // Skip closed nodes
                }

                const tentativeG = (gScore.get(current) || Infinity) + neighbor.weight;

                if (!openSet.has(neighbor.node)) {
                    openSet.add(neighbor.node);
                } else if (tentativeG >= (gScore.get(neighbor.node) || Infinity)) {
                    continue; // Not a better path
                }

                // This is the best path so far
                cameFrom.set(neighbor.node, current);
                gScore.set(neighbor.node, tentativeG);
                fScore.set(neighbor.node, tentativeG + this.heuristic(
                    { id: neighbor.node, location: neighbor.location },
                    goalNode,
                    preferences
                ));
            }
        }

        return null; // No path found
    }

    // Heuristic function for A* (Manhattan distance + time factors)
    heuristic(node1, node2, preferences) {
        const distance = this.calculateDistance(
            node1.location.latitude, node1.location.longitude,
            node2.location.latitude, node2.location.longitude
        );

        // Convert distance to time estimate
        let timeEstimate = distance / 1000 / 25 * 60; // Assuming 25 km/h average speed

        // Apply preference weights
        if (preferences.minimize_time) {
            timeEstimate *= 0.8;
        }
        if (preferences.minimize_transfers) {
            timeEstimate *= 1.2; // Prefer direct routes
        }
        if (preferences.accessibility_required) {
            timeEstimate *= 1.1; // Account for accessibility requirements
        }

        return timeEstimate;
    }

    // Build transit network graph
    async buildTransitGraph() {
        try {
            const routes = await this.getAllRoutes();
            const stops = await this.getAllStops();
            const graph = {};

            // Initialize graph nodes
            stops.forEach(stop => {
                graph[stop.id] = [];
            });

            // Add edges based on routes
            for (const route of routes) {
                if (!route.stops || route.stops.length < 2) continue;

                for (let i = 0; i < route.stops.length - 1; i++) {
                    const currentStopId = route.stops[i];
                    const nextStopId = route.stops[i + 1];

                    const currentStop = stops.find(s => s.id === currentStopId);
                    const nextStop = stops.find(s => s.id === nextStopId);

                    if (currentStop && nextStop) {
                        const weight = await this.calculateSegmentWeight(currentStop, nextStop, route);
                        
                        graph[currentStopId].push({
                            node: nextStopId,
                            route: route.id,
                            weight: weight,
                            mode: 'bus',
                            location: nextStop.location
                        });
                    }
                }
            }

            return graph;

        } catch (error) {
            console.error('Error building transit graph:', error);
            throw error;
        }
    }

    // Calculate weight for graph edge (time-based with real-time factors)
    async calculateSegmentWeight(fromStop, toStop, route) {
        try {
            const distance = this.calculateDistance(
                fromStop.location.latitude, fromStop.location.longitude,
                toStop.location.latitude, toStop.location.longitude
            );

            // Base travel time (distance / average speed)
            let baseTime = (distance / 1000) / 25 * 60; // 25 km/h average, result in minutes

            // Apply real-time factors
            const trafficFactor = await this.getTrafficFactor(fromStop.location, toStop.location);
            const timeFactor = this.getTimeOfDayFactor();
            const routeFactor = await this.getRouteReliabilityFactor(route.id);

            const adjustedTime = baseTime * trafficFactor * timeFactor * routeFactor;

            // Add dwell time at stops
            const dwellTime = 2; // 2 minutes average dwell time

            return Math.round(adjustedTime + dwellTime);

        } catch (error) {
            console.error('Error calculating segment weight:', error);
            return 5; // Default 5 minutes
        }
    }

    // Get traffic factor for a route segment
    async getTrafficFactor(fromLocation, toLocation) {
        const cacheKey = `${fromLocation.latitude},${fromLocation.longitude}-${toLocation.latitude},${toLocation.longitude}`;
        
        if (this.trafficCache.has(cacheKey)) {
            const cached = this.trafficCache.get(cacheKey);
            if (Date.now() - cached.timestamp < 5 * 60 * 1000) { // 5 minute cache
                return cached.factor;
            }
        }

        // Simulate traffic factor based on time of day
        const hour = new Date().getHours();
        let factor = 1.0;

        if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
            factor = 1.5; // Peak hours
        } else if (hour >= 22 || hour <= 6) {
            factor = 0.8; // Off-peak hours
        }

        // Add random variation
        factor += (Math.random() - 0.5) * 0.2;

        this.trafficCache.set(cacheKey, {
            factor: factor,
            timestamp: Date.now()
        });

        return Math.max(0.5, Math.min(2.0, factor));
    }

    // Get time-of-day adjustment factor
    getTimeOfDayFactor() {
        const hour = new Date().getHours();
        
        // Rush hours have higher delays
        if ((hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19)) {
            return 1.3;
        }
        
        // Night hours are faster
        if (hour >= 22 || hour <= 6) {
            return 0.7;
        }
        
        return 1.0;
    }

    // Get route reliability factor
    async getRouteReliabilityFactor(routeId) {
        try {
            // Get recent performance data for this route
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - 7); // Last 7 days

            const analyticsSnapshot = await db.collection('analytics')
                .where('route_performance.route_id', '==', routeId)
                .where('date', '>=', cutoffDate.toISOString().split('T')[0])
                .limit(7)
                .get();

            if (analyticsSnapshot.empty) {
                return 1.0; // Default reliability
            }

            let totalOnTime = 0;
            let totalTrips = 0;

            analyticsSnapshot.forEach(doc => {
                const data = doc.data();
                if (data.route_performance) {
                    totalOnTime += data.route_performance.on_time_trips || 0;
                    totalTrips += data.route_performance.total_trips || 0;
                }
            });

            if (totalTrips === 0) {
                return 1.0;
            }

            const onTimeRate = totalOnTime / totalTrips;
            
            // Convert on-time rate to reliability factor
            // Higher on-time rate = lower factor (more reliable)
            return Math.max(0.8, Math.min(1.2, 1.2 - onTimeRate * 0.4));

        } catch (error) {
            console.error('Error calculating route reliability factor:', error);
            return 1.0;
        }
    }

    // Helper methods
    async getAllRoutes() {
        const snapshot = await db.collection('routes').where('active', '==', true).get();
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    }

    async getAllStops() {
        const snapshot = await db.collection('stops').get();
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    }

    async findNearestStop(location, maxDistance = 1000) {
        const stops = await this.getAllStops();
        let nearestStop = null;
        let minDistance = maxDistance;

        stops.forEach(stop => {
            const distance = this.calculateDistance(
                location.lat, location.lng,
                stop.location.latitude, stop.location.longitude
            );

            if (distance < minDistance) {
                minDistance = distance;
                nearestStop = stop;
            }
        });

        return nearestStop;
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

    // Reconstruct path from Dijkstra's algorithm result
    reconstructPath(previous, startNode, endNode, distances) {
        const path = [];
        let currentNode = endNode;
        let totalTransfers = 0;
        let lastRoute = null;

        while (currentNode && currentNode !== startNode) {
            const prev = previous.get(currentNode);
            if (!prev) break;

            path.unshift({
                from: prev.from,
                to: currentNode,
                route: prev.via,
                mode: prev.mode,
                weight: prev.weight
            });

            if (lastRoute && lastRoute !== prev.via) {
                totalTransfers++;
            }
            lastRoute = prev.via;

            currentNode = prev.from;
        }

        return {
            path: path,
            totalTime: distances.get(endNode),
            totalDistance: this.calculatePathDistance(path),
            transfers: totalTransfers
        };
    }

    calculatePathDistance(path) {
        // Simplified distance calculation
        return path.reduce((total, segment) => total + (segment.distance || 1000), 0);
    }

    // Route ranking and scoring
    rankRoutes(routes, preferences) {
        return routes
            .map(route => ({
                ...route,
                score: this.calculateRouteScore(route, preferences)
            }))
            .sort((a, b) => a.score - b.score); // Lower score is better
    }

    calculateRouteScore(route, preferences) {
        let score = 0;

        // Time weight (most important factor)
        score += route.total_time * (preferences.time_weight || 0.4);

        // Transfer penalty
        score += (route.transfers || 0) * (preferences.transfer_penalty || 50);

        // Walking distance penalty
        score += (route.walking_distance || 0) / 100 * (preferences.walking_penalty || 10);

        // Cost factor
        score += (route.cost || 0) * (preferences.cost_weight || 0.1);

        // Reliability bonus/penalty
        score += (1 - (route.confidence || 0.8)) * 30;

        return Math.round(score);
    }

    calculateRouteCost(path) {
        // Simplified cost calculation - in reality, this would be more complex
        const basefare = 2.50; // Base fare
        const transferPenalty = 0.50; // Additional cost per transfer
        
        return basefare + (path.transfers || 0) * transferPenalty;
    }

    // Clear cached data
    clearCache() {
        this.routeCache.clear();
        this.trafficCache.clear();
        console.log('Route optimization cache cleared');
    }
}

module.exports = new RouteOptimization();
