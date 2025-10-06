const admin = require('firebase-admin');
const etaPrediction = require('../../functions/algorithms/etaPrediction');

// Mock Firebase
jest.mock('firebase-admin', () => ({
    firestore: jest.fn(() => ({
        collection: jest.fn(() => ({
            doc: jest.fn(() => ({
                get: jest.fn(),
                set: jest.fn(),
                update: jest.fn()
            })),
            get: jest.fn(),
            add: jest.fn(),
            where: jest.fn(() => ({
                get: jest.fn(),
                orderBy: jest.fn(() => ({
                    limit: jest.fn(() => ({
                        get: jest.fn()
                    }))
                }))
            }))
        }))
    })),
    firestore: {
        FieldValue: {
            serverTimestamp: jest.fn(() => 'mock-timestamp')
        },
        GeoPoint: jest.fn((lat, lng) => ({ latitude: lat, longitude: lng }))
    }
}));

describe('ETA Prediction Algorithm', () => {
    let mockDb;

    beforeEach(() => {
        mockDb = {
            collection: jest.fn(() => ({
                doc: jest.fn(() => ({
                    get: jest.fn().mockResolvedValue({
                        exists: true,
                        data: () => ({
                            route_id: 'route_1',
                            location: { latitude: 28.6139, longitude: 77.2090 },
                            speed: 25,
                            capacity: 50,
                            current_load: 30,
                            status: 'active'
                        })
                    })
                })),
                get: jest.fn().mockResolvedValue({
                    docs: [
                        {
                            id: 'bus_1',
                            data: () => ({
                                route_id: 'route_1',
                                location: { latitude: 28.6139, longitude: 77.2090 },
                                speed: 25,
                                capacity: 50,
                                current_load: 30,
                                status: 'active'
                            })
                        }
                    ]
                }),
                add: jest.fn().mockResolvedValue({ id: 'mock-doc-id' })
            }))
        };

        // Mock the db instance
        etaPrediction.db = mockDb;
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    describe('predictArrivalTime', () => {
        it('should predict arrival time for a bus and stop', async () => {
            const bus = {
                id: 'bus_1',
                route_id: 'route_1',
                location: { latitude: 28.6139, longitude: 77.2090 },
                speed: 25,
                capacity: 50,
                current_load: 30,
                status: 'active'
            };

            const stop = {
                id: 'stop_1',
                name: 'Test Stop',
                location: { latitude: 28.6149, longitude: 77.2100 }
            };

            const prediction = await etaPrediction.predictArrivalTime(bus, stop);

            expect(prediction).toBeDefined();
            expect(prediction.bus_id).toBe('bus_1');
            expect(prediction.stop_id).toBe('stop_1');
            expect(prediction.predicted_arrival).toBeInstanceOf(Date);
            expect(prediction.confidence).toBeGreaterThan(0);
            expect(prediction.delay_minutes).toBeGreaterThan(0);
        });

        it('should handle invalid input gracefully', async () => {
            const bus = null;
            const stop = {
                id: 'stop_1',
                location: { latitude: 28.6149, longitude: 77.2100 }
            };

            const prediction = await etaPrediction.predictArrivalTime(bus, stop);
            expect(prediction).toBeNull();
        });

        it('should calculate distance correctly', () => {
            const pos1 = { lat: 28.6139, lng: 77.2090 };
            const pos2 = { lat: 28.6149, lng: 77.2100 };

            const distance = etaPrediction.calculateDistance(pos1, pos2);

            expect(distance).toBeGreaterThan(0);
            expect(distance).toBeLessThan(200); // Should be less than 200 meters
        });

        it('should apply traffic factor correctly', () => {
            // Mock date to peak hour
            const originalDate = Date;
            global.Date = jest.fn(() => ({
                getHours: () => 8 // Peak hour
            }));

            const trafficFactor = etaPrediction.getTrafficFactor();
            expect(trafficFactor).toBeGreaterThan(1); // Should be higher during peak

            global.Date = originalDate;
        });
    });

    describe('generateAllPredictions', () => {
        it('should generate predictions for all active buses', async () => {
            const mockStops = [
                {
                    id: 'stop_1',
                    location: { latitude: 28.6149, longitude: 77.2100 },
                    routes: ['route_1']
                }
            ];

            mockDb.collection.mockReturnValue({
                get: jest.fn().mockResolvedValue({
                    docs: mockStops.map(stop => ({
                        id: stop.id,
                        data: () => stop
                    }))
                })
            });

            await etaPrediction.generateAllPredictions();

            expect(mockDb.collection).toHaveBeenCalledWith('buses');
            expect(mockDb.collection).toHaveBeenCalledWith('stops');
        });
    });

    describe('LSTM Prediction', () => {
        it('should fallback to simple prediction when LSTM fails', async () => {
            const bus = {
                id: 'bus_1',
                location: { latitude: 28.6139, longitude: 77.2090 },
                speed: 25
            };

            const stop = {
                id: 'stop_1',
                location: { latitude: 28.6149, longitude: 77.2100 }
            };

            // Force LSTM to fail
            etaPrediction.model = null;
            etaPrediction.useSimplePredictor = true;

            const prediction = await etaPrediction.predictArrivalTime(bus, stop);

            expect(prediction).toBeDefined();
            expect(prediction.method).toBe('Simple');
        });
    });
});
