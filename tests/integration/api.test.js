const request = require('supertest');
const admin = require('firebase-admin');

// Mock Firebase Admin
jest.mock('firebase-admin', () => ({
    initializeApp: jest.fn(),
    firestore: jest.fn(() => ({
        collection: jest.fn(() => ({
            doc: jest.fn(() => ({
                get: jest.fn().mockResolvedValue({
                    exists: true,
                    data: () => ({
                        id: 'test-bus',
                        route_id: 'route_1',
                        location: { latitude: 28.6139, longitude: 77.2090 },
                        speed: 25,
                        status: 'active'
                    })
                }),
                set: jest.fn().mockResolvedValue(),
                update: jest.fn().mockResolvedValue()
            })),
            get: jest.fn().mockResolvedValue({
                docs: [{
                    id: 'test-bus',
                    data: () => ({
                        route_id: 'route_1',
                        location: { latitude: 28.6139, longitude: 77.2090 },
                        speed: 25,
                        status: 'active'
                    })
                }]
            }),
            where: jest.fn(() => ({
                get: jest.fn().mockResolvedValue({
                    docs: []
                })
            }))
        }))
    })),
    auth: jest.fn(() => ({
        verifyIdToken: jest.fn().mockResolvedValue({
            uid: 'test-user'
        })
    }))
}));

// Import app after mocking
const express = require('express');
const app = express();
app.use(express.json());

// Import routes
const busController = require('../../functions/controllers/busController');
const predictionController = require('../../functions/controllers/predictionController');

app.use('/api/buses', busController);
app.use('/api/predictions', predictionController);

describe('API Integration Tests', () => {
    describe('Bus Controller', () => {
        describe('GET /api/buses/nearby', () => {
            it('should return nearby buses', async () => {
                const response = await request(app)
                    .get('/api/buses/nearby')
                    .query({
                        lat: 28.6139,
                        lng: 77.2090,
                        radius: 1000
                    });

                expect(response.status).toBe(200);
                expect(response.body.success).toBe(true);
                expect(Array.isArray(response.body.buses)).toBe(true);
            });

            it('should return 400 for missing coordinates', async () => {
                const response = await request(app)
                    .get('/api/buses/nearby');

                expect(response.status).toBe(400);
                expect(response.body.error).toBe('Latitude and longitude are required');
            });
        });

        describe('GET /api/buses/:busId', () => {
            it('should return bus details', async () => {
                const response = await request(app)
                    .get('/api/buses/test-bus');

                expect(response.status).toBe(200);
                expect(response.body.success).toBe(true);
                expect(response.body.bus.id).toBe('test-bus');
            });

            it('should return 404 for non-existent bus', async () => {
                // Mock non-existent bus
                const mockDb = admin.firestore();
                mockDb.collection().doc().get.mockResolvedValueOnce({
                    exists: false
                });

                const response = await request(app)
                    .get('/api/buses/non-existent');

                expect(response.status).toBe(404);
                expect(response.body.error).toBe('Bus not found');
            });
        });

        describe('PUT /api/buses/:busId/location', () => {
            it('should update bus location', async () => {
                const response = await request(app)
                    .put('/api/buses/test-bus/location')
                    .send({
                        latitude: 28.6140,
                        longitude: 77.2091,
                        speed: 30
                    });

                expect(response.status).toBe(200);
                expect(response.body.success).toBe(true);
                expect(response.body.message).toBe('Location updated successfully');
            });

            it('should return 400 for invalid coordinates', async () => {
                const response = await request(app)
                    .put('/api/buses/test-bus/location')
                    .send({
                        latitude: 'invalid',
                        longitude: 77.2091
                    });

                expect(response.status).toBe(400);
            });
        });

        describe('POST /api/buses', () => {
            it('should create new bus', async () => {
                const response = await request(app)
                    .post('/api/buses')
                    .send({
                        bus_id: 'new-bus',
                        route_id: 'route_1',
                        capacity: 50
                    });

                expect(response.status).toBe(201);
                expect(response.body.success).toBe(true);
                expect(response.body.bus.id).toBe('new-bus');
            });

            it('should return 400 for missing required fields', async () => {
                const response = await request(app)
                    .post('/api/buses')
                    .send({
                        bus_id: 'new-bus'
                        // Missing route_id and capacity
                    });

                expect(response.status).toBe(400);
                expect(response.body.error).toContain('required');
            });
        });
    });

    describe('Prediction Controller', () => {
        describe('GET /api/predictions/nearby', () => {
            it('should return nearby predictions', async () => {
                const response = await request(app)
                    .get('/api/predictions/nearby')
                    .query({
                        lat: 28.6139,
                        lng: 77.2090,
                        radius: 1000
                    });

                expect(response.status).toBe(200);
                expect(response.body.success).toBe(true);
                expect(Array.isArray(response.body.predictions)).toBe(true);
            });

            it('should return 400 for missing coordinates', async () => {
                const response = await request(app)
                    .get('/api/predictions/nearby');

                expect(response.status).toBe(400);
                expect(response.body.error).toBe('Latitude and longitude are required');
            });
        });

        describe('GET /api/predictions/accuracy', () => {
            it('should return prediction accuracy metrics', async () => {
                const response = await request(app)
                    .get('/api/predictions/accuracy')
                    .query({
                        days: 7
                    });

                expect(response.status).toBe(200);
                expect(response.body.success).toBe(true);
                expect(response.body.metrics).toBeDefined();
                expect(typeof response.body.metrics.overall_accuracy).toBe('number');
            });
        });
    });

    describe('Error Handling', () => {
        it('should handle database connection errors', async () => {
            // Mock database error
            const mockDb = admin.firestore();
            mockDb.collection().get.mockRejectedValueOnce(new Error('Database connection failed'));

            const response = await request(app)
                .get('/api/buses');

            expect(response.status).toBe(500);
            expect(response.body.error).toBe('Internal server error');
        });

        it('should handle invalid JSON in request body', async () => {
            const response = await request(app)
                .post('/api/buses')
                .set('Content-Type', 'application/json')
                .send('invalid json');

            expect(response.status).toBe(400);
        });
    });

    describe('Rate Limiting', () => {
        it('should handle multiple concurrent requests', async () => {
            const requests = Array(10).fill().map(() =>
                request(app)
                    .get('/api/buses/nearby')
                    .query({
                        lat: 28.6139,
                        lng: 77.2090
                    })
            );

            const responses = await Promise.all(requests);
            
            responses.forEach(response => {
                expect(response.status).toBe(200);
            });
        });
    });
});
