/**
 * Daily Data Logger Service
 * Automatically logs all passenger movements, actions, and data to Firebase
 * Creates daily collections for analytics and tracking
 */

class DailyDataLogger {
    constructor() {
        this.db = null;
        this.initialized = false;
        this.sessionId = this.generateSessionId();
        this.currentDate = this.getTodayString();
        this.initialize();
    }

    initialize() {
        if (typeof firebase !== 'undefined' && firebase.firestore) {
            this.db = firebase.firestore();
            this.initialized = true;
            console.log('📊 Daily Data Logger initialized');
            
            // Log session start
            this.logSessionStart();
            
            // Setup automatic page unload logging
            window.addEventListener('beforeunload', () => {
                this.logSessionEnd();
            });
        } else {
            console.warn('⚠️ Firebase not available, retrying...');
            setTimeout(() => this.initialize(), 1000);
        }
    }

    generateSessionId() {
        return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    getTodayString() {
        const today = new Date();
        return `${today.getFullYear()}_${String(today.getMonth() + 1).padStart(2, '0')}_${String(today.getDate()).padStart(2, '0')}`;
    }

    getCurrentTimestamp() {
        return firebase.firestore.FieldValue.serverTimestamp();
    }

    async logSessionStart() {
        if (!this.initialized) return;

        try {
            const sessionData = {
                sessionId: this.sessionId,
                action: 'session_start',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                userAgent: navigator.userAgent,
                platform: navigator.platform,
                language: navigator.language,
                screenResolution: `${screen.width}x${screen.height}`,
                url: window.location.href,
                referrer: document.referrer || 'direct',
                deviceType: this.getDeviceType()
            };

            // Store in daily collection
            await this.db.collection(`daily_logs_${this.currentDate}`).add(sessionData);
            
            // Also store in sessions collection for tracking
            await this.db.collection('sessions').doc(this.sessionId).set(sessionData);

            console.log('✅ Session start logged:', this.sessionId);
        } catch (error) {
            console.error('Error logging session start:', error);
        }
    }

    async logSessionEnd() {
        if (!this.initialized) return;

        try {
            const endData = {
                sessionId: this.sessionId,
                action: 'session_end',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                duration: Date.now() - parseInt(this.sessionId.split('_')[1])
            };

            await this.db.collection(`daily_logs_${this.currentDate}`).add(endData);
            console.log('✅ Session end logged');
        } catch (error) {
            console.error('Error logging session end:', error);
        }
    }

    getDeviceType() {
        const ua = navigator.userAgent;
        if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
            return 'tablet';
        }
        if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) {
            return 'mobile';
        }
        return 'desktop';
    }

    // Log user login
    async logLogin(userId, userEmail, role) {
        if (!this.initialized) return;

        try {
            const loginData = {
                sessionId: this.sessionId,
                action: 'user_login',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                userId: userId,
                userEmail: userEmail,
                role: role,
                loginTime: new Date().toISOString()
            };

            await this.db.collection(`daily_logs_${this.currentDate}`).add(loginData);
            await this.db.collection('user_activity').add(loginData);

            console.log('✅ Login logged for user:', userEmail);
        } catch (error) {
            console.error('Error logging login:', error);
        }
    }

    // Log route search
    async logRouteSearch(searchData) {
        if (!this.initialized) return;

        try {
            const logData = {
                sessionId: this.sessionId,
                action: 'route_search',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                origin: searchData.origin,
                destination: searchData.destination,
                optimizeFor: searchData.optimizeFor || 'time',
                searchTime: new Date().toISOString(),
                resultsCount: searchData.resultsCount || 0
            };

            await this.db.collection(`daily_logs_${this.currentDate}`).add(logData);
            await this.db.collection('route_searches').add(logData);

            console.log('✅ Route search logged:', searchData.origin, '→', searchData.destination);
        } catch (error) {
            console.error('Error logging route search:', error);
        }
    }

    // Log ticket booking
    async logBooking(bookingData) {
        if (!this.initialized) return;

        try {
            const logData = {
                sessionId: this.sessionId,
                action: 'ticket_booking',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                userId: bookingData.userId,
                from: bookingData.from,
                to: bookingData.to,
                amount: bookingData.amount,
                ticketType: bookingData.ticketType,
                passengerCount: bookingData.passengerCount,
                bookingId: bookingData.bookingId || 'pending',
                status: bookingData.status || 'confirmed'
            };

            // Store in daily logs
            await this.db.collection(`daily_logs_${this.currentDate}`).add(logData);
            
            // Store in bookings collection
            await this.db.collection('bookings').add(bookingData);

            // Update daily stats
            await this.updateDailyStats('bookings', bookingData.amount);

            console.log('✅ Booking logged:', bookingData.from, '→', bookingData.to);
        } catch (error) {
            console.error('Error logging booking:', error);
        }
    }

    // Log page view
    async logPageView(pageName, additionalData = {}) {
        if (!this.initialized) return;

        try {
            const logData = {
                sessionId: this.sessionId,
                action: 'page_view',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                pageName: pageName,
                url: window.location.href,
                ...additionalData
            };

            await this.db.collection(`daily_logs_${this.currentDate}`).add(logData);

            console.log('✅ Page view logged:', pageName);
        } catch (error) {
            console.error('Error logging page view:', error);
        }
    }

    // Log button click
    async logButtonClick(buttonName, context = {}) {
        if (!this.initialized) return;

        try {
            const logData = {
                sessionId: this.sessionId,
                action: 'button_click',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                buttonName: buttonName,
                page: window.location.pathname,
                ...context
            };

            await this.db.collection(`daily_logs_${this.currentDate}`).add(logData);
        } catch (error) {
            console.error('Error logging button click:', error);
        }
    }

    // Log user movement/navigation
    async logNavigation(from, to) {
        if (!this.initialized) return;

        try {
            const logData = {
                sessionId: this.sessionId,
                action: 'navigation',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                from: from,
                to: to,
                navigationTime: new Date().toISOString()
            };

            await this.db.collection(`daily_logs_${this.currentDate}`).add(logData);
        } catch (error) {
            console.error('Error logging navigation:', error);
        }
    }

    // Log form submission
    async logFormSubmission(formName, formData = {}) {
        if (!this.initialized) return;

        try {
            const logData = {
                sessionId: this.sessionId,
                action: 'form_submission',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                formName: formName,
                formData: formData
            };

            await this.db.collection(`daily_logs_${this.currentDate}`).add(logData);
        } catch (error) {
            console.error('Error logging form submission:', error);
        }
    }

    // Update daily statistics
    async updateDailyStats(metric, value = 1) {
        if (!this.initialized) return;

        try {
            const statsRef = this.db.collection('daily_stats').doc(this.currentDate);
            const statsDoc = await statsRef.get();

            if (statsDoc.exists) {
                // Increment existing stats
                await statsRef.update({
                    [metric]: firebase.firestore.FieldValue.increment(value),
                    lastUpdated: this.getCurrentTimestamp()
                });
            } else {
                // Create new stats document
                await statsRef.set({
                    date: this.currentDate,
                    [metric]: value,
                    createdAt: this.getCurrentTimestamp(),
                    lastUpdated: this.getCurrentTimestamp()
                });
            }
        } catch (error) {
            console.error('Error updating daily stats:', error);
        }
    }

    // Log error
    async logError(errorType, errorMessage, stackTrace = '') {
        if (!this.initialized) return;

        try {
            const errorData = {
                sessionId: this.sessionId,
                action: 'error',
                timestamp: this.getCurrentTimestamp(),
                date: this.currentDate,
                errorType: errorType,
                errorMessage: errorMessage,
                stackTrace: stackTrace,
                url: window.location.href,
                userAgent: navigator.userAgent
            };

            await this.db.collection(`daily_logs_${this.currentDate}`).add(errorData);
            await this.db.collection('errors').add(errorData);
        } catch (error) {
            console.error('Error logging error:', error);
        }
    }

    // Get daily stats summary
    async getDailyStatsSummary(date = null) {
        if (!this.initialized) return null;

        try {
            const targetDate = date || this.currentDate;
            const statsDoc = await this.db.collection('daily_stats').doc(targetDate).get();

            if (statsDoc.exists) {
                return statsDoc.data();
            }
            return null;
        } catch (error) {
            console.error('Error getting daily stats:', error);
            return null;
        }
    }

    // Get all logs for today
    async getTodayLogs() {
        if (!this.initialized) return [];

        try {
            const logsSnapshot = await this.db.collection(`daily_logs_${this.currentDate}`)
                .orderBy('timestamp', 'desc')
                .limit(100)
                .get();

            return logsSnapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
        } catch (error) {
            console.error('Error getting today\'s logs:', error);
            return [];
        }
    }
}

// Create global instance
window.dailyDataLogger = new DailyDataLogger();

// Export for module usage
if (typeof module !== 'undefined' && module.exports) {
    module.exports = DailyDataLogger;
}
