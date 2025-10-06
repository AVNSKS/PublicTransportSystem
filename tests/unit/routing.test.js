const routeOptimization = require('../../functions/algorithms/routeOptimization');

describe('Route Optimization Algorithm', () => {
    beforeEach(() => {
        // Mock database calls
        routeOptimization.getAllRoutes = jest.fn().mockResolvedValue([
            {
                id: 'route_1',
                name: 'Route 1',
                stops: ['stop_1', 'stop_2', 'stop_3'],
                active: true
            }
        ]);

        routeOptimization.getAllStops = jest.fn().mockResolvedValue([
            {
                id: 'stop_1',
                name: 'Stop 1',
                location: { latitude: 28.6139, longitude: 77.2090 }
            },
            {
                id: 'stop_2',
                name: 'Stop 2',
                location: { latitude: 28.6149, longitude: 77.2100 }
            },
            {
                id: 'stop_3',
                name: 'Stop 3',
                location: { latitude: 28.6159, longitude: 77.2110 }
            }
        ]);
    });

    describe('planOptimalRoute', () => {
        it('should return route options for valid origin and destination', async () => {
            const origin = { lat: 28.6139, lng: 77.2090 };
            const destination = { lat: 28.6159, lng: 77.2110 };

            const routes = await routeOptimization.planOptimalRoute(origin, destination);

            expect(routes).toBeDefined();
            expect(Array.isArray(routes)).toBe(true);
        });

        it('should handle invalid coordinates', async () => {
            const origin = null;
            const destination = { lat: 28.6159, lng: 77.2110 };

            await expect(routeOptimization.planOptimalRoute(origin, destination))
                .rejects.toThrow();
        });
    });

    describe('Dijkstra Algorithm', () => {
        it('should find shortest path between nodes', () => {
            const graph = {
                'A': [{ node: 'B', weight: 4 }, { node: 'C', weight: 2 }],
                'B': [{ node: 'D', weight: 3 }],
                'C': [{ node: 'D', weight: 1 }],
                'D': []
            };

            const result = routeOptimization.dijkstra(graph, 'A', 'D');

            expect(result).toBeDefined();
            expect(result.totalTime).toBe(3); // A -> C -> D = 2 + 1 = 3
        });

        it('should return null for unreachable destination', () => {
            const graph = {
                'A': [{ node: 'B', weight: 1 }],
                'B': [],
                'C': []
            };

            const result = routeOptimization.dijkstra(graph, 'A', 'C');
            expect(result).toBeNull();
        });
    });

    describe('calculateDistance', () => {
        it('should calculate distance between two coordinates', () => {
            const lat1 = 28.6139;
            const lon1 = 77.2090;
            const lat2 = 28.6149;
            const lon2 = 77.2100;

            const distance = routeOptimization.calculateDistance(lat1, lon1, lat2, lon2);

            expect(distance).toBeGreaterThan(0);
            expect(distance).toBeLessThan(200); // Should be reasonable distance
        });

        it('should return 0 for same coordinates', () => {
            const distance = routeOptimization.calculateDistance(28.6139, 77.2090, 28.6139, 77.2090);
            expect(distance).toBe(0);
        });
    });

    describe('heuristic function', () => {
        it('should calculate heuristic value', () => {
            const node1 = {
                location: { latitude: 28.6139, longitude: 77.2090 }
            };
            const node2 = {
                location: { latitude: 28.6149, longitude: 77.2100 }
            };
            const preferences = { minimize_time: true };

            const heuristic = routeOptimization.heuristic(node1, node2, preferences);

            expect(heuristic).toBeGreaterThan(0);
            expect(typeof heuristic).toBe('number');
        });
    });

    describe('rankRoutes', () => {
        it('should rank routes by score', () => {
            const routes = [
                { total_time: 30, transfers: 1, cost: 5, confidence: 0.9 },
                { total_time: 25, transfers: 0, cost: 3, confidence: 0.8 },
                { total_time: 35, transfers: 2, cost: 4, confidence: 0.95 }
            ];

            const preferences = {
                time_weight: 0.5,
                transfer_penalty: 20,
                cost_weight: 0.1
            };

            const rankedRoutes = routeOptimization.rankRoutes(routes, preferences);

            expect(rankedRoutes).toBeDefined();
            expect(rankedRoutes.length).toBe(3);
            expect(rankedRoutes[0].score).toBeLessThanOrEqual(rankedRoutes[1].score);
        });
    });
});
