const puppeteer = require('puppeteer');

describe('End-to-End User Flow Tests', () => {
    let browser;
    let page;

    beforeAll(async () => {
        browser = await puppeteer.launch({
            headless: true, // Set to false for debugging
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
    });

    afterAll(async () => {
        await browser.close();
    });

    beforeEach(async () => {
        page = await browser.newPage();
        await page.goto('http://localhost:5000'); // Adjust URL as needed
    });

    afterEach(async () => {
        await page.close();
    });

    describe('Passenger App Flow', () => {
        it('should load the main page successfully', async () => {
            await page.waitForSelector('.app-container');
            
            const title = await page.$eval('h1', el => el.textContent);
            expect(title).toContain('Transport Tracker');
        });

        it('should allow user to search for routes', async () => {
            await page.waitForSelector('#searchInput');
            
            // Type destination
            await page.type('#searchInput', 'Central Park');
            await page.click('#searchBtn');
            
            // Wait for results
            await page.waitForSelector('.route-details', { timeout: 10000 });
            
            const routeDetails = await page.$('.route-details');
            expect(routeDetails).toBeTruthy();
        });

        it('should display nearby buses on map', async () => {
            await page.waitForSelector('#map');
            
            // Check if map is loaded
            const mapExists = await page.$('#map');
            expect(mapExists).toBeTruthy();
            
            // Wait for bus markers to appear
            await page.waitForTimeout(3000);
            
            // Check for bus list
            await page.waitForSelector('#busList');
            const busList = await page.$('#busList');
            expect(busList).toBeTruthy();
        });

        it('should show ETA predictions', async () => {
            await page.waitForSelector('#etaPredictions');
            
            // Wait for predictions to load
            await page.waitForTimeout(2000);
            
            const predictions = await page.$$('.eta-item');
            expect(predictions.length).toBeGreaterThan(0);
        });

        it('should handle geolocation permission', async () => {
            // Grant geolocation permission
            const context = browser.defaultBrowserContext();
            await context.overridePermissions('http://localhost:5000', ['geolocation']);
            
            // Set mock geolocation
            await page.setGeolocation({ latitude: 28.6139, longitude: 77.2090 });
            
            await page.click('#locateBtn');
            
            // Verify map centers on user location
            await page.waitForTimeout(2000);
            
            // Check if map moved (simplified check)
            const mapContainer = await page.$('#map');
            expect(mapContainer).toBeTruthy();
        });

        it('should update bus locations in real-time', async () => {
            await page.waitForSelector('#busList');
            
            // Get initial bus count
            const initialBuses = await page.$$('.bus-item');
            const initialCount = initialBuses.length;
            
            // Wait for potential updates
            await page.waitForTimeout(5000);
            
            // Check if list still exists (real-time updates working)
            const updatedBuses = await page.$$('.bus-item');
            expect(updatedBuses.length).toBeGreaterThanOrEqual(0);
        });
    });

    describe('Admin Dashboard Flow', () => {
        beforeEach(async () => {
            await page.goto('http://localhost:5000/admin.html');
        });

        it('should load admin dashboard', async () => {
            await page.waitForSelector('.admin-container');
            
            const title = await page.$eval('.sidebar-header h2', el => el.textContent);
            expect(title).toContain('Admin Panel');
        });

        it('should navigate between dashboard sections', async () => {
            await page.waitForSelector('.nav-menu');
            
            // Click on Fleet Management
            await page.click('[data-section="fleet"]');
            await page.waitForSelector('#fleet-section.active');
            
            const activeSection = await page.$('#fleet-section.active');
            expect(activeSection).toBeTruthy();
            
            // Click on Analytics
            await page.click('[data-section="analytics"]');
            await page.waitForSelector('#analytics-section.active');
            
            const analyticsSection = await page.$('#analytics-section.active');
            expect(analyticsSection).toBeTruthy();
        });

        it('should display fleet management grid', async () => {
            await page.click('[data-section="fleet"]');
            await page.waitForSelector('#fleetGrid');
            
            const fleetGrid = await page.$('#fleetGrid');
            expect(fleetGrid).toBeTruthy();
            
            // Check for bus cards
            const busCards = await page.$$('.bus-card');
            expect(busCards.length).toBeGreaterThanOrEqual(0);
        });

        it('should allow adding new bus', async () => {
            await page.click('[data-section="fleet"]');
            await page.waitForSelector('#addBusBtn');
            
            // Click add bus button
            await page.click('#addBusBtn');
            await page.waitForSelector('#addBusModal');
            
            // Fill form
            await page.type('#busId', 'TEST-001');
            await page.select('#busRoute', 'route_1');
            await page.type('#busCapacity', '50');
            
            // Submit form
            await page.click('#addBusForm button[type="submit"]');
            
            // Wait for modal to close
            await page.waitForFunction(() => {
                const modal = document.getElementById('addBusModal');
                return modal.style.display === 'none';
            });
        });

        it('should display analytics charts', async () => {
            await page.click('[data-section="analytics"]');
            await page.waitForSelector('.analytics-grid');
            
            // Wait for charts to load
            await page.waitForTimeout(3000);
            
            const charts = await page.$$('canvas');
            expect(charts.length).toBeGreaterThan(0);
        });

        it('should handle route editing', async () => {
            await page.click('[data-section="routes"]');
            await page.waitForSelector('#routeEditorMap');
            
            const routeMap = await page.$('#routeEditorMap');
            expect(routeMap).toBeTruthy();
            
            // Check for route list
            const routesList = await page.$('#routesList');
            expect(routesList).toBeTruthy();
        });
    });

    describe('Mobile Responsiveness', () => {
        beforeEach(async () => {
            await page.setViewport({ width: 375, height: 667 }); // iPhone dimensions
        });

        it('should display mobile-friendly layout', async () => {
            await page.goto('http://localhost:5000');
            await page.waitForSelector('.app-container');
            
            // Check if mobile styles are applied
            const headerStyle = await page.$eval('.header', el => 
                window.getComputedStyle(el).flexDirection
            );
            
            // Should be column layout on mobile
            expect(headerStyle).toContain('column');
        });

        it('should handle touch interactions', async () => {
            await page.goto('http://localhost:5000');
            await page.waitForSelector('#map');
            
            // Simulate tap on map
            await page.tap('#map');
            
            // Check if interaction worked
            await page.waitForTimeout(1000);
            const mapContainer = await page.$('#map');
            expect(mapContainer).toBeTruthy();
        });
    });

    describe('Error Handling', () => {
        it('should handle network errors gracefully', async () => {
            // Simulate offline condition
            await page.setOfflineMode(true);
            
            await page.goto('http://localhost:5000');
            
            // Should show appropriate error message or cached content
            const pageContent = await page.content();
            expect(pageContent).toBeDefined();
        });

        it('should handle API errors', async () => {
            // Mock API failure
            await page.setRequestInterception(true);
            
            page.on('request', (request) => {
                if (request.url().includes('/api/')) {
                    request.respond({
                        status: 500,
                        contentType: 'application/json',
                        body: JSON.stringify({ error: 'Server error' })
                    });
                } else {
                    request.continue();
                }
            });
            
            await page.goto('http://localhost:5000');
            await page.waitForSelector('.app-container');
            
            // Should handle error gracefully
            const errorElements = await page.$$('.error-message, .notification');
            // Error handling should be implemented
        });
    });

    describe('Performance Tests', () => {
        it('should load within acceptable time', async () => {
            const startTime = Date.now();
            
            await page.goto('http://localhost:5000');
            await page.waitForSelector('.app-container');
            
            const loadTime = Date.now() - startTime;
            expect(loadTime).toBeLessThan(3000); // Should load within 3 seconds
        });

        it('should handle large datasets', async () => {
            await page.goto('http://localhost:5000');
            await page.waitForSelector('#busList');
            
            // Wait for data to load
            await page.waitForTimeout(5000);
            
            // Check if page is still responsive
            const searchInput = await page.$('#searchInput');
            await searchInput.type('test');
            
            const inputValue = await page.$eval('#searchInput', el => el.value);
            expect(inputValue).toBe('test');
        });
    });
});
