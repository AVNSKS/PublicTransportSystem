class FleetManagement {
    constructor() {
        this.db = firebase.firestore();
        this.buses = [];
        this.routes = [];
        this.currentFilter = {
            search: '',
            route: '',
            status: ''
        };
        this.initializeFleetManagement();
    }

    async initializeFleetManagement() {
        await this.loadRoutes();
        await this.loadBuses();
        this.setupEventListeners();
        this.startRealTimeUpdates();
    }

    async loadRoutes() {
        try {
            const snapshot = await this.db.collection('routes').get();
            this.routes = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            this.populateRouteFilters();
        } catch (error) {
            console.error('Error loading routes:', error);
        }
    }

    async loadBuses() {
        try {
            const snapshot = await this.db.collection('buses').get();
            this.buses = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            this.renderFleetGrid();
            this.updateFleetStats();
        } catch (error) {
            console.error('Error loading buses:', error);
        }
    }

    populateRouteFilters() {
        const routeFilter = document.getElementById('routeFilter');
        const busRouteSelect = document.getElementById('busRoute');
        
        // Clear existing options
        routeFilter.innerHTML = '<option value="">All Routes</option>';
        busRouteSelect.innerHTML = '<option value="">Select Route</option>';
        
        this.routes.forEach(route => {
            const option1 = new Option(route.name, route.id);
            const option2 = new Option(route.name, route.id);
            
            routeFilter.appendChild(option1);
            busRouteSelect.appendChild(option2);
        });
    }

    setupEventListeners() {
        // Search and filter controls
        document.getElementById('busSearchInput').addEventListener('input', (e) => {
            this.currentFilter.search = e.target.value.toLowerCase();
            this.renderFleetGrid();
        });

        document.getElementById('routeFilter').addEventListener('change', (e) => {
            this.currentFilter.route = e.target.value;
            this.renderFleetGrid();
        });

        document.getElementById('statusFilter').addEventListener('change', (e) => {
            this.currentFilter.status = e.target.value;
            this.renderFleetGrid();
        });

        // Add bus functionality
        document.getElementById('addBusBtn').addEventListener('click', () => {
            this.showAddBusModal();
        });

        document.getElementById('addBusForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.addNewBus();
        });

        // Modal controls
        document.querySelector('.close').addEventListener('click', () => {
            this.hideAddBusModal();
        });

        window.addEventListener('click', (e) => {
            const modal = document.getElementById('addBusModal');
            if (e.target === modal) {
                this.hideAddBusModal();
            }
        });
    }

    startRealTimeUpdates() {
        // Listen for real-time bus updates
        this.db.collection('buses').onSnapshot((snapshot) => {
            snapshot.docChanges().forEach((change) => {
                const busData = { id: change.doc.id, ...change.doc.data() };
                
                if (change.type === 'added') {
                    this.buses.push(busData);
                } else if (change.type === 'modified') {
                    const index = this.buses.findIndex(bus => bus.id === busData.id);
                    if (index !== -1) {
                        this.buses[index] = busData;
                    }
                } else if (change.type === 'removed') {
                    this.buses = this.buses.filter(bus => bus.id !== change.doc.id);
                }
            });
            
            this.renderFleetGrid();
            this.updateFleetStats();
        });
    }

    renderFleetGrid() {
        const fleetGrid = document.getElementById('fleetGrid');
        const filteredBuses = this.filterBuses();
        
        if (filteredBuses.length === 0) {
            fleetGrid.innerHTML = `
                <div class="empty-state">
                    <h3>No buses found</h3>
                    <p>Try adjusting your search criteria or add a new bus.</p>
                </div>
            `;
            return;
        }

        fleetGrid.innerHTML = filteredBuses.map(bus => this.createBusCard(bus)).join('');
    }

    filterBuses() {
        return this.buses.filter(bus => {
            const matchesSearch = !this.currentFilter.search || 
                bus.id.toLowerCase().includes(this.currentFilter.search) ||
                bus.route_id.toLowerCase().includes(this.currentFilter.search);
            
            const matchesRoute = !this.currentFilter.route || 
                bus.route_id === this.currentFilter.route;
            
            const matchesStatus = !this.currentFilter.status || 
                bus.status === this.currentFilter.status;
            
            return matchesSearch && matchesRoute && matchesStatus;
        });
    }

    createBusCard(bus) {
        const route = this.routes.find(r => r.id === bus.route_id);
        const routeName = route ? route.name : bus.route_id;
        
        const lastUpdated = bus.last_updated ? 
            new Date(bus.last_updated.seconds * 1000).toLocaleTimeString() : 
            'Never';
        
        const loadPercentage = Math.round((bus.current_load / bus.capacity) * 100);
        
        return `
            <div class="bus-card" data-bus-id="${bus.id}">
                <div class="bus-header">
                    <div class="bus-id">Bus ${bus.id}</div>
                    <div class="bus-status status-${bus.status}">${bus.status.toUpperCase()}</div>
                </div>
                
                <div class="bus-details">
                    <div class="detail-row">
                        <span class="detail-label">Route:</span>
                        <span class="detail-value">${routeName}</span>
                    </div>
                    
                    <div class="detail-row">
                        <span class="detail-label">Capacity:</span>
                        <span class="detail-value">${bus.current_load}/${bus.capacity} (${loadPercentage}%)</span>
                    </div>
                    
                    <div class="detail-row">
                        <span class="detail-label">Speed:</span>
                        <span class="detail-value">${bus.speed || 0} km/h</span>
                    </div>
                    
                    <div class="detail-row">
                        <span class="detail-label">Last Updated:</span>
                        <span class="detail-value">${lastUpdated}</span>
                    </div>
                </div>
                
                <div class="load-indicator">
                    <div class="load-bar">
                        <div class="load-fill" style="width: ${loadPercentage}%; background-color: ${this.getLoadColor(loadPercentage)};"></div>
                    </div>
                </div>
                
                <div class="bus-actions">
                    <button class="btn btn-sm btn-primary" onclick="fleetManager.viewBusDetails('${bus.id}')">
                        📍 Track
                    </button>
                    <button class="btn btn-sm btn-secondary" onclick="fleetManager.editBus('${bus.id}')">
                        ✏️ Edit
                    </button>
                    <button class="btn btn-sm btn-warning" onclick="fleetManager.toggleMaintenance('${bus.id}')">
                        🔧 ${bus.status === 'maintenance' ? 'Activate' : 'Maintenance'}
                    </button>
                </div>
            </div>
        `;
    }

    getLoadColor(percentage) {
        if (percentage < 50) return '#27ae60';
        if (percentage < 80) return '#f39c12';
        return '#e74c3c';
    }

    updateFleetStats() {
        const activeBuses = this.buses.filter(bus => bus.status === 'active').length;
        const totalPassengers = this.buses.reduce((sum, bus) => sum + (bus.current_load || 0), 0);
        
        document.getElementById('activeBusesCount').textContent = activeBuses;
        document.getElementById('totalPassengersCount').textContent = totalPassengers;
    }

    showAddBusModal() {
        document.getElementById('addBusModal').style.display = 'block';
    }

    hideAddBusModal() {
        document.getElementById('addBusModal').style.display = 'none';
        document.getElementById('addBusForm').reset();
    }

    async addNewBus() {
        const busId = document.getElementById('busId').value;
        const routeId = document.getElementById('busRoute').value;
        const capacity = parseInt(document.getElementById('busCapacity').value);

        try {
            // Check if bus ID already exists
            const existingBus = await this.db.collection('buses').doc(busId).get();
            if (existingBus.exists) {
                alert('Bus ID already exists!');
                return;
            }

            const newBus = {
                route_id: routeId,
                location: new firebase.firestore.GeoPoint(0, 0), // Default location
                speed: 0,
                capacity: capacity,
                current_load: 0,
                status: 'offline',
                last_updated: firebase.firestore.FieldValue.serverTimestamp()
            };

            await this.db.collection('buses').doc(busId).set(newBus);
            
            this.hideAddBusModal();
            this.showNotification('Bus added successfully!', 'success');
            
        } catch (error) {
            console.error('Error adding bus:', error);
            this.showNotification('Error adding bus. Please try again.', 'error');
        }
    }

    async viewBusDetails(busId) {
        const bus = this.buses.find(b => b.id === busId);
        if (!bus) return;

        // Focus on the bus location in the live map
        if (window.liveMap && bus.location) {
            const position = {
                lat: bus.location.latitude,
                lng: bus.location.longitude
            };
            
            window.liveMap.setCenter(position);
            window.liveMap.setZoom(16);
            
            // Show info window
            const infoWindow = new google.maps.InfoWindow({
                content: `
                    <div style="padding: 10px;">
                        <h3>Bus ${bus.id}</h3>
                        <p><strong>Route:</strong> ${bus.route_id}</p>
                        <p><strong>Speed:</strong> ${bus.speed} km/h</p>
                        <p><strong>Load:</strong> ${bus.current_load}/${bus.capacity}</p>
                    </div>
                `
            });
            
            // Find the marker for this bus and open info window
            if (window.busMarkers && window.busMarkers.has(busId)) {
                infoWindow.open(window.liveMap, window.busMarkers.get(busId));
            }
        }
        
        // Switch to dashboard to show the map
        this.switchToSection('dashboard');
    }

    async editBus(busId) {
        // Implement bus editing functionality
        console.log('Editing bus:', busId);
        // This would typically open an edit modal with current bus details
    }

    async toggleMaintenance(busId) {
        try {
            const bus = this.buses.find(b => b.id === busId);
            if (!bus) return;

            const newStatus = bus.status === 'maintenance' ? 'active' : 'maintenance';
            
            await this.db.collection('buses').doc(busId).update({
                status: newStatus,
                last_updated: firebase.firestore.FieldValue.serverTimestamp()
            });

            this.showNotification(
                `Bus ${busId} status changed to ${newStatus}`, 
                'success'
            );

        } catch (error) {
            console.error('Error updating bus status:', error);
            this.showNotification('Error updating bus status', 'error');
        }
    }

    switchToSection(sectionName) {
        // Hide all sections
        document.querySelectorAll('.content-section').forEach(section => {
            section.classList.remove('active');
        });
        
        // Show target section
        document.getElementById(`${sectionName}-section`).classList.add('active');
        
        // Update navigation
        document.querySelectorAll('.nav-link').forEach(link => {
            link.classList.remove('active');
        });
        
        document.querySelector(`[data-section="${sectionName}"]`).classList.add('active');
        
        // Update page title
        document.getElementById('pageTitle').textContent = 
            sectionName.charAt(0).toUpperCase() + sectionName.slice(1);
    }

    showNotification(message, type = 'info') {
        // Create notification element
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        notification.innerHTML = `
            <div class="notification-content">
                <span>${message}</span>
                <button class="notification-close">&times;</button>
            </div>
        `;

        // Add to page
        document.body.appendChild(notification);

        // Auto remove after 3 seconds
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 3000);

        // Manual close
        notification.querySelector('.notification-close').addEventListener('click', () => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        });
    }

    // Export fleet data
    async exportFleetData() {
        try {
            const csvContent = this.convertToCSV(this.buses);
            const blob = new Blob([csvContent], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = url;
            a.download = `fleet-data-${new Date().toISOString().split('T')[0]}.csv`;
            a.click();
            
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Error exporting fleet data:', error);
        }
    }

    convertToCSV(data) {
        const headers = ['Bus ID', 'Route ID', 'Status', 'Capacity', 'Current Load', 'Speed', 'Last Updated'];
        const csvRows = [headers.join(',')];
        
        data.forEach(bus => {
            const row = [
                bus.id,
                bus.route_id,
                bus.status,
                bus.capacity,
                bus.current_load || 0,
                bus.speed || 0,
                bus.last_updated ? new Date(bus.last_updated.seconds * 1000).toISOString() : ''
            ];
            csvRows.push(row.join(','));
        });
        
        return csvRows.join('\n');
    }
}

// Initialize fleet management
const fleetManager = new FleetManagement();
