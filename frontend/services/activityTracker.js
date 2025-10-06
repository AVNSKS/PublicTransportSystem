/**
 * Activity Tracker Service
 * Tracks all user activities and stores them in Firestore
 * Organized by date for easy daily analysis
 */

class ActivityTracker {
    constructor() {
        this.db = null;
        this.currentUser = null;
        this.sessionId = this.generateSessionId();
        this.isOnline = navigator.onLine;
        
        // Initialize Firestore if available
        if (typeof firebase !== 'undefined' && firebase.firestore) {
            this.db = firebase.firestore();
            console.log('✅ ActivityTracker: Firestore initialized');
        } else {
            console.warn('⚠️ ActivityTracker: Firestore not available, using localStorage');
        }
        
        // Listen for online/offline status
        window.addEventListener('online', () => {
            this.isOnline = true;
            this.syncOfflineData();
        });
        
        window.addEventListener('offline', () => {
            this.isOnline = false;
        });
    }
    
    /**
     * Initialize tracker with user information
     */
    init(userEmail, userRole) {
        this.currentUser = {
            email: userEmail,
            role: userRole,
            sessionId: this.sessionId
        };
        
        console.log('🔍 ActivityTracker initialized for:', userEmail);
        
        // Track login activity
        this.track('user_login', {
            timestamp: new Date(),
            device: this.getDeviceInfo()
        });
    }
    
    /**
     * Track any user activity
     * @param {string} action - The action being performed (e.g., 'search', 'view_bus', 'click_route')
     * @param {object} data - Additional data about the action
     */
    async track(action, data = {}) {
        if (!this.currentUser) {
            console.warn('⚠️ ActivityTracker: No user logged in, skipping track');
            return;
        }
        
        const today = this.getDateString(new Date());
        const timestamp = new Date();
        
        const activity = {
            userId: this.currentUser.email,
            userRole: this.currentUser.role,
            sessionId: this.sessionId,
            action: action,
            timestamp: timestamp,
            date: today,
            data: data,
            browser: this.getBrowserInfo(),
            device: this.getDeviceInfo(),
            location: await this.getLocationInfo()
        };
        
        console.log(`📊 Tracking: ${action}`, data);
        
        // Store in Firestore
        if (this.db && this.isOnline) {
            try {
                await this.saveToFirestore(activity, today);
            } catch (error) {
                console.error('❌ Error saving to Firestore:', error);
                this.saveToLocalStorage(activity);
            }
        } else {
            // Store offline in localStorage
            this.saveToLocalStorage(activity);
        }
        
        // Update daily analytics
        this.updateDailyAnalytics(action, data);
    }
    
    /**
     * Save activity to Firestore
     */
    async saveToFirestore(activity, date) {
        try {
            // Store in user-specific collection organized by date
            const userActivityRef = this.db
                .collection('userActivities')
                .doc(activity.userId)
                .collection('activities')
                .doc(date)
                .collection('actions');
            
            await userActivityRef.add(activity);
            
            // Also store in global daily activities for admin
            const dailyActivityRef = this.db
                .collection('dailyActivities')
                .doc(date)
                .collection('allActions');
            
            await dailyActivityRef.add(activity);
            
            console.log('✅ Activity saved to Firestore');
        } catch (error) {
            console.error('❌ Firestore save error:', error);
            throw error;
        }
    }
    
    /**
     * Save to localStorage when offline
     */
    saveToLocalStorage(activity) {
        try {
            const offlineKey = 'offline_activities';
            const offline = JSON.parse(localStorage.getItem(offlineKey) || '[]');
            
            offline.push({
                ...activity,
                timestamp: activity.timestamp.toISOString()
            });
            
            localStorage.setItem(offlineKey, JSON.stringify(offline));
            console.log('💾 Activity saved to localStorage (offline mode)');
        } catch (error) {
            console.error('❌ localStorage save error:', error);
        }
    }
    
    /**
     * Sync offline data when back online
     */
    async syncOfflineData() {
        const offlineKey = 'offline_activities';
        const offline = JSON.parse(localStorage.getItem(offlineKey) || '[]');
        
        if (offline.length === 0) return;
        
        console.log(`🔄 Syncing ${offline.length} offline activities...`);
        
        for (const activity of offline) {
            try {
                activity.timestamp = new Date(activity.timestamp);
                const date = this.getDateString(activity.timestamp);
                await this.saveToFirestore(activity, date);
            } catch (error) {
                console.error('❌ Error syncing activity:', error);
            }
        }
        
        // Clear offline storage
        localStorage.removeItem(offlineKey);
        console.log('✅ Offline data synced');
    }
    
    /**
     * Update daily analytics (admin dashboard data)
     */
    async updateDailyAnalytics(action, data) {
        if (!this.db || !this.isOnline) return;
        
        const today = this.getDateString(new Date());
        
        try {
            const analyticsRef = this.db.collection('dailyAnalytics').doc(today);
            
            // Get current analytics
            const doc = await analyticsRef.get();
            const current = doc.exists ? doc.data() : this.getDefaultAnalytics();
            
            // Update counters based on action
            this.updateAnalyticsCounters(current, action, data);
            
            // Save updated analytics
            await analyticsRef.set(current, { merge: true });
            
            console.log('📈 Daily analytics updated');
        } catch (error) {
            console.error('❌ Error updating analytics:', error);
        }
    }
    
    /**
     * Get default analytics structure
     */
    getDefaultAnalytics() {
        return {
            date: this.getDateString(new Date()),
            totalUsers: new Set(),
            totalLogins: 0,
            totalSearches: 0,
            totalBusViews: 0,
            totalRouteViews: 0,
            totalBookings: 0,
            popularSearches: {},
            popularRoutes: {},
            popularBuses: {},
            peakHours: Array(24).fill(0),
            deviceTypes: { mobile: 0, desktop: 0, tablet: 0 },
            browsers: {},
            userRoles: { admin: 0, user: 0, manager: 0 }
        };
    }
    
    /**
     * Update analytics counters
     */
    updateAnalyticsCounters(analytics, action, data) {
        const hour = new Date().getHours();
        
        // Add user to unique users set
        if (this.currentUser) {
            if (!analytics.totalUsers) analytics.totalUsers = [];
            if (!analytics.totalUsers.includes(this.currentUser.email)) {
                analytics.totalUsers.push(this.currentUser.email);
            }
        }
        
        // Update action-specific counters
        switch (action) {
            case 'user_login':
                analytics.totalLogins = (analytics.totalLogins || 0) + 1;
                analytics.userRoles[this.currentUser.role] = (analytics.userRoles[this.currentUser.role] || 0) + 1;
                break;
                
            case 'search':
                analytics.totalSearches = (analytics.totalSearches || 0) + 1;
                if (data.query) {
                    analytics.popularSearches[data.query] = (analytics.popularSearches[data.query] || 0) + 1;
                }
                break;
                
            case 'view_bus':
                analytics.totalBusViews = (analytics.totalBusViews || 0) + 1;
                if (data.busId) {
                    analytics.popularBuses[data.busId] = (analytics.popularBuses[data.busId] || 0) + 1;
                }
                break;
                
            case 'view_route':
                analytics.totalRouteViews = (analytics.totalRouteViews || 0) + 1;
                if (data.routeId) {
                    analytics.popularRoutes[data.routeId] = (analytics.popularRoutes[data.routeId] || 0) + 1;
                }
                break;
                
            case 'book_ticket':
                analytics.totalBookings = (analytics.totalBookings || 0) + 1;
                break;
        }
        
        // Update peak hours
        analytics.peakHours[hour] = (analytics.peakHours[hour] || 0) + 1;
        
        // Update device type
        const device = this.getDeviceInfo().type;
        analytics.deviceTypes[device] = (analytics.deviceTypes[device] || 0) + 1;
        
        // Update browser
        const browser = this.getBrowserInfo().name;
        analytics.browsers[browser] = (analytics.browsers[browser] || 0) + 1;
    }
    
    /**
     * Track page view
     */
    trackPageView(pageName, pageUrl) {
        this.track('page_view', {
            pageName: pageName,
            pageUrl: pageUrl,
            referrer: document.referrer
        });
    }
    
    /**
     * Track search query
     */
    trackSearch(query, results) {
        this.track('search', {
            query: query,
            resultsCount: results ? results.length : 0,
            results: results
        });
    }
    
    /**
     * Track bus view
     */
    trackBusView(busId, busInfo) {
        this.track('view_bus', {
            busId: busId,
            busInfo: busInfo
        });
    }
    
    /**
     * Track route view
     */
    trackRouteView(routeId, routeInfo) {
        this.track('view_route', {
            routeId: routeId,
            routeInfo: routeInfo
        });
    }
    
    /**
     * Track button click
     */
    trackClick(buttonName, buttonId, additionalData = {}) {
        this.track('click', {
            buttonName: buttonName,
            buttonId: buttonId,
            ...additionalData
        });
    }
    
    /**
     * Track booking
     */
    trackBooking(bookingDetails) {
        this.track('book_ticket', bookingDetails);
    }
    
    /**
     * Track logout
     */
    trackLogout() {
        this.track('user_logout', {
            sessionDuration: Date.now() - this.sessionStartTime
        });
    }
    
    /**
     * Utility: Generate session ID
     */
    generateSessionId() {
        return 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }
    
    /**
     * Utility: Get date string in YYYY-MM-DD format
     */
    getDateString(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    
    /**
     * Utility: Get device information
     */
    getDeviceInfo() {
        const ua = navigator.userAgent;
        let type = 'desktop';
        
        if (/mobile/i.test(ua)) type = 'mobile';
        else if (/tablet|ipad/i.test(ua)) type = 'tablet';
        
        return {
            type: type,
            userAgent: ua,
            platform: navigator.platform,
            language: navigator.language,
            screenWidth: window.screen.width,
            screenHeight: window.screen.height
        };
    }
    
    /**
     * Utility: Get browser information
     */
    getBrowserInfo() {
        const ua = navigator.userAgent;
        let browserName = 'Unknown';
        let browserVersion = 'Unknown';
        
        if (ua.includes('Firefox/')) {
            browserName = 'Firefox';
            browserVersion = ua.split('Firefox/')[1].split(' ')[0];
        } else if (ua.includes('Chrome/')) {
            browserName = 'Chrome';
            browserVersion = ua.split('Chrome/')[1].split(' ')[0];
        } else if (ua.includes('Safari/') && !ua.includes('Chrome')) {
            browserName = 'Safari';
            browserVersion = ua.split('Version/')[1]?.split(' ')[0] || 'Unknown';
        } else if (ua.includes('Edg/')) {
            browserName = 'Edge';
            browserVersion = ua.split('Edg/')[1].split(' ')[0];
        }
        
        return {
            name: browserName,
            version: browserVersion,
            userAgent: ua
        };
    }
    
    /**
     * Utility: Get location information (if available)
     */
    async getLocationInfo() {
        // For privacy, we'll just get approximate location from IP
        // In production, you might want to use a geolocation API
        try {
            const response = await fetch('https://ipapi.co/json/');
            const data = await response.json();
            return {
                city: data.city,
                region: data.region,
                country: data.country_name,
                timezone: data.timezone
            };
        } catch (error) {
            return {
                city: 'Unknown',
                region: 'Unknown',
                country: 'Unknown',
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
            };
        }
    }
    
    /**
     * Get user activity history
     */
    async getUserActivity(userId, startDate, endDate) {
        if (!this.db) return [];
        
        try {
            const activities = [];
            const userRef = this.db
                .collection('userActivities')
                .doc(userId)
                .collection('activities');
            
            const snapshot = await userRef.get();
            
            for (const dateDoc of snapshot.docs) {
                const actionsSnapshot = await dateDoc.ref.collection('actions').get();
                actionsSnapshot.forEach(actionDoc => {
                    activities.push({
                        id: actionDoc.id,
                        ...actionDoc.data()
                    });
                });
            }
            
            return activities;
        } catch (error) {
            console.error('❌ Error fetching user activity:', error);
            return [];
        }
    }
    
    /**
     * Get daily analytics (for admin dashboard)
     */
    async getDailyAnalytics(date) {
        if (!this.db) return null;
        
        try {
            const dateString = this.getDateString(date);
            const doc = await this.db.collection('dailyAnalytics').doc(dateString).get();
            
            if (doc.exists) {
                return doc.data();
            }
            return null;
        } catch (error) {
            console.error('❌ Error fetching daily analytics:', error);
            return null;
        }
    }
    
    /**
     * Get analytics for date range
     */
    async getAnalyticsRange(startDate, endDate) {
        if (!this.db) return [];
        
        try {
            const analytics = [];
            const current = new Date(startDate);
            
            while (current <= endDate) {
                const dateString = this.getDateString(current);
                const doc = await this.db.collection('dailyAnalytics').doc(dateString).get();
                
                if (doc.exists) {
                    analytics.push({
                        date: dateString,
                        ...doc.data()
                    });
                }
                
                current.setDate(current.getDate() + 1);
            }
            
            return analytics;
        } catch (error) {
            console.error('❌ Error fetching analytics range:', error);
            return [];
        }
    }
}

// Create global instance
window.activityTracker = new ActivityTracker();

console.log('✅ ActivityTracker service loaded');
