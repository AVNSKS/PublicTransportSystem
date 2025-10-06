class BookingManager {
    constructor() {
        this.db = firebase.firestore();
        this.currentBookingData = null;
        this.setupEventListeners();
        // Import priority queue manager
        if (typeof BookingPriorityManager !== 'undefined') {
            this.priorityManager = new BookingPriorityManager();
        }
    }

    setupEventListeners() {
        // Ticket type change
        document.querySelectorAll('input[name="ticketType"]').forEach(radio => {
            radio.addEventListener('change', () => {
                this.updatePricing();
            });
        });

        // Passenger count change
        document.getElementById('passengerCount').addEventListener('change', () => {
            this.updatePricing();
        });

        // Confirm booking button
        document.getElementById('confirmBookingBtn').addEventListener('click', () => {
            this.confirmBooking();
        });

        // Close booking modal
        document.querySelectorAll('.close').forEach(closeBtn => {
            closeBtn.addEventListener('click', (e) => {
                if (e.target.closest('#bookingModal')) {
                    this.closeBookingModal();
                }
            });
        });
    }

    openBookingModal(routeData) {
        // Check if user is logged in
        if (!window.authManager || !window.authManager.isLoggedIn()) {
            showNotification('Please login to book tickets', 'error');
            window.authManager.showLoginModal();
            return;
        }

        this.currentBookingData = routeData;
        this.populateBookingDetails(routeData);
        this.updatePricing();
        document.getElementById('bookingModal').style.display = 'block';
    }

    closeBookingModal() {
        document.getElementById('bookingModal').style.display = 'none';
        this.currentBookingData = null;
    }

    populateBookingDetails(routeData) {
        document.getElementById('bookingFrom').textContent = routeData.origin;
        document.getElementById('bookingTo').textContent = routeData.destination;
        document.getElementById('bookingRoute').textContent = routeData.description;
        document.getElementById('bookingTime').textContent = `${routeData.totalTime} min`;
        
        // Calculate base price based on distance
        const basePrice = this.calculatePrice(routeData.totalDistance);
        document.getElementById('bookingPrice').textContent = `₹${basePrice}`;
        
        // Reset form to default values
        document.querySelector('input[name="ticketType"][value="single"]').checked = true;
        document.getElementById('passengerCount').value = '1';
    }

    calculatePrice(distance) {
        // Mumbai local train pricing (simplified)
        if (distance <= 5) return 15;
        if (distance <= 15) return 20;
        if (distance <= 30) return 25;
        if (distance <= 50) return 35;
        return 45;
    }

    updatePricing() {
        if (!this.currentBookingData) return;

        const ticketType = document.querySelector('input[name="ticketType"]:checked').value;
        const passengerCount = parseInt(document.getElementById('passengerCount').value);
        const basePrice = this.calculatePrice(this.currentBookingData.totalDistance);
        
        let ticketPrice = basePrice;
        
        // Apply pricing based on ticket type
        switch (ticketType) {
            case 'single':
                ticketPrice = basePrice;
                break;
            case 'return':
                ticketPrice = Math.round(basePrice * 1.8); // 10% discount on return
                break;
            case 'monthly':
                ticketPrice = Math.round(basePrice * 20); // Monthly pass
                break;
        }

        // Multiply by passenger count
        const totalTicketPrice = ticketPrice * passengerCount;
        const bookingFee = Math.max(2, Math.round(totalTicketPrice * 0.05)); // 5% booking fee, minimum ₹2
        const totalAmount = totalTicketPrice + bookingFee;

        // Update UI
        document.getElementById('ticketPrice').textContent = `₹${totalTicketPrice}`;
        document.getElementById('totalAmount').textContent = `₹${totalAmount}`;

        // Update ticket type labels with current prices
        document.querySelector('input[value="single"] + span').textContent = `Single Journey - ₹${basePrice}`;
        document.querySelector('input[value="return"] + span').textContent = `Return Journey - ₹${Math.round(basePrice * 1.8)}`;
        document.querySelector('input[value="monthly"] + span').textContent = `Monthly Pass - ₹${Math.round(basePrice * 20)}`;
    }

    async confirmBooking() {
        if (!window.authManager || !window.authManager.isLoggedIn()) {
            showNotification('Please login to complete booking', 'error');
            return;
        }

        if (!this.currentBookingData) {
            showNotification('No booking data available', 'error');
            return;
        }

        const user = window.authManager.getCurrentUser();
        const ticketType = document.querySelector('input[name="ticketType"]:checked').value;
        const passengerCount = parseInt(document.getElementById('passengerCount').value);
        const totalAmount = document.getElementById('totalAmount').textContent.replace('₹', '');

        try {
            showNotification('Processing booking request...', 'info');
            
            // Get passenger data for priority calculation
            const passengerDoc = await this.db.collection('passengers').doc(user.uid).get();
            const passengerData = passengerDoc.exists ? passengerDoc.data() : {
                uid: user.uid,
                name: user.displayName || user.email,
                loyaltyTier: 'bronze',
                totalBookings: 0,
                rfmScore: { segment: 'New' }
            };
            
            const bookingData = {
                passengerId: user.uid,
                userId: user.uid,
                userEmail: user.email,
                userName: passengerData.name,
                fromStation: this.currentBookingData.origin,
                toStation: this.currentBookingData.destination,
                from: this.currentBookingData.origin,
                to: this.currentBookingData.destination,
                route: this.currentBookingData.description,
                ticketType: ticketType,
                passengerCount: passengerCount,
                amount: parseInt(totalAmount),
                totalAmount: parseInt(totalAmount),
                totalTime: this.currentBookingData.totalTime,
                distance: this.currentBookingData.totalDistance,
                bookingDate: firebase.firestore.FieldValue.serverTimestamp(),
                journeyDate: firebase.firestore.FieldValue.serverTimestamp(),
                status: 'pending', // Will be updated to 'confirmed' after processing
                channel: 'web', // Track booking channel
                ticketId: this.generateTicketId(),
                qrCode: this.generateQRCode(),
                // Priority queue data
                loyaltyTier: passengerData.loyaltyTier,
                rfmSegment: passengerData.rfmScore?.segment || 'New'
            };
            
            // Add to priority queue (if available)
            if (this.priorityManager) {
                const queuedBooking = this.priorityManager.addBookingRequest(passengerData, bookingData);
                console.log(`📊 Booking queued with priority: ${queuedBooking.priority}`);
                showNotification(
                    `Booking queued (Priority: ${passengerData.loyaltyTier.toUpperCase()})`, 
                    'info'
                );
            }
            
            // Simulate payment processing
            await this.simulatePayment();
            
            // Update status to confirmed
            bookingData.status = 'confirmed';
            bookingData.confirmedAt = firebase.firestore.FieldValue.serverTimestamp();
            
            // Save booking to Firestore
            const bookingRef = await this.db.collection('bookings').add(bookingData);
            console.log('Booking saved:', bookingRef.id);
            
            // Log booking to daily data logger
            if (window.dailyDataLogger) {
                window.dailyDataLogger.logBooking({
                    userId: user.uid,
                    from: bookingData.from,
                    to: bookingData.to,
                    amount: bookingData.amount,
                    ticketType: bookingData.ticketType,
                    passengerCount: bookingData.passengerCount,
                    bookingId: bookingRef.id,
                    status: 'confirmed'
                });
            }
            
            // Update user's booking history
            await this.updateUserBookings(user.uid, bookingData);
            
            showNotification('🎫 Ticket booked successfully!', 'success');
            this.showBookingConfirmation(bookingData);
            this.closeBookingModal();
            
            // Log activity for analytics
            if (window.activityTracker) {
                window.activityTracker.trackAction('booking_confirmed', {
                    ticketId: bookingData.ticketId,
                    route: `${bookingData.from} → ${bookingData.to}`,
                    amount: bookingData.amount
                });
            }
            
        } catch (error) {
            console.error('Booking error:', error);
            showNotification('Booking failed. Please try again.', 'error');
        }
    }

    async simulatePayment() {
        // Simulate payment processing delay
        return new Promise(resolve => {
            setTimeout(resolve, 2000);
        });
    }

    generateTicketId() {
        const prefix = 'MR'; // Mumbai Railway
        const timestamp = Date.now().toString().slice(-6);
        const random = Math.random().toString(36).substring(2, 6).toUpperCase();
        return `${prefix}${timestamp}${random}`;
    }

    generateQRCode() {
        // Generate a simple QR code data string
        return `MR-TICKET-${this.generateTicketId()}-${Date.now()}`;
    }

    async updateUserBookings(userId, bookingData) {
        try {
            const userRef = this.db.collection('users').doc(userId);
            await userRef.update({
                bookings: firebase.firestore.FieldValue.arrayUnion(bookingData.ticketId)
            });
        } catch (error) {
            console.error('Error updating user bookings:', error);
        }
    }

    showBookingConfirmation(bookingData) {
        const message = `
            <div style="text-align: center; padding: 10px;">
                <h3>🎫 Booking Confirmed!</h3>
                <p><strong>Ticket ID:</strong> ${bookingData.ticketId}</p>
                <p><strong>Route:</strong> ${bookingData.from} → ${bookingData.to}</p>
                <p><strong>Passengers:</strong> ${bookingData.passengerCount}</p>
                <p><strong>Amount Paid:</strong> ₹${bookingData.totalAmount}</p>
                <p style="font-size: 12px; color: #666;">
                    Show this ticket to the conductor or scan QR code at station
                </p>
            </div>
        `;
        
        // Create a temporary modal for confirmation
        this.showConfirmationModal(message);
    }

    showConfirmationModal(content) {
        // Create temporary confirmation modal
        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.style.display = 'block';
        modal.innerHTML = `
            <div class="modal-content" style="max-width: 400px;">
                <div class="modal-header">
                    <h2>Booking Confirmation</h2>
                    <span class="close">&times;</span>
                </div>
                ${content}
                <button class="submit-btn" onclick="this.closest('.modal').remove()">Close</button>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        // Auto-remove after 10 seconds
        setTimeout(() => {
            if (modal.parentNode) {
                modal.remove();
            }
        }, 10000);
        
        // Close on click
        modal.querySelector('.close').addEventListener('click', () => {
            modal.remove();
        });
    }

    // Method to be called from route planner
    bookTicket(routeData) {
        this.openBookingModal(routeData);
    }
}

// Global booking manager instance
let bookingManager = null;

// Initialize booking manager when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    bookingManager = new BookingManager();
});

// Export for use in other files
window.bookingManager = bookingManager;