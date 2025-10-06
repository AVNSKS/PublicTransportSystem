const admin = require('firebase-admin');

const db = admin.firestore();

class NotificationService {
    constructor() {
        this.fcm = admin.messaging();
        this.notificationQueue = [];
        this.processingQueue = false;
    }

    // Send push notification to user devices
    async sendPushNotification(userToken, notification, data = {}) {
        try {
            const message = {
                token: userToken,
                notification: {
                    title: notification.title,
                    body: notification.body,
                    icon: notification.icon || '/icons/bus-icon.png'
                },
                data: {
                    ...data,
                    click_action: data.click_action || 'FLUTTER_NOTIFICATION_CLICK'
                },
                android: {
                    notification: {
                        priority: 'high',
                        defaultSound: true,
                        channelId: 'transport_tracker'
                    }
                },
                apns: {
                    payload: {
                        aps: {
                            sound: 'default',
                            badge: 1
                        }
                    }
                }
            };

            const response = await this.fcm.send(message);
            console.log('Successfully sent message:', response);
            return response;

        } catch (error) {
            console.error('Error sending push notification:', error);
            throw error;
        }
    }

    // Send notification to multiple users
    async sendMulticastNotification(userTokens, notification, data = {}) {
        try {
            if (!userTokens || userTokens.length === 0) {
                throw new Error('No user tokens provided');
            }

            const message = {
                tokens: userTokens,
                notification: {
                    title: notification.title,
                    body: notification.body,
                    icon: notification.icon || '/icons/bus-icon.png'
                },
                data: {
                    ...data,
                    timestamp: new Date().toISOString()
                },
                android: {
                    notification: {
                        priority: 'high',
                        defaultSound: true,
                        channelId: 'transport_tracker'
                    }
                },
                apns: {
                    payload: {
                        aps: {
                            sound: 'default',
                            badge: 1
                        }
                    }
                }
            };

            const response = await this.fcm.sendMulticast(message);
            
            console.log(`Successfully sent to ${response.successCount} devices`);
            if (response.failureCount > 0) {
                console.log(`Failed to send to ${response.failureCount} devices`);
                this.handleFailedTokens(response.responses, userTokens);
            }

            return response;

        } catch (error) {
            console.error('Error sending multicast notification:', error);
            throw error;
        }
    }

    // Send ETA notification to passengers
    async sendETANotification(busId, stopId, etaMinutes) {
        try {
            // Get passengers who are subscribed to this route
            const subscriptionsSnapshot = await db.collection('passenger_subscriptions')
                .where('bus_id', '==', busId)
                .where('stop_id', '==', stopId)
                .where('notifications_enabled', '==', true)
                .get();

            if (subscriptionsSnapshot.empty) {
                console.log('No subscribers for ETA notification');
                return;
            }

            const userTokens = [];
            const passengerIds = [];

            subscriptionsSnapshot.docs.forEach(doc => {
                const subscription = doc.data();
                if (subscription.fcm_token) {
                    userTokens.push(subscription.fcm_token);
                    passengerIds.push(subscription.passenger_id);
                }
            });

            if (userTokens.length === 0) {
                console.log('No valid FCM tokens found');
                return;
            }

            const notification = {
                title: `Bus ${busId} Update`,
                body: etaMinutes <= 2 ? 
                    `Your bus is arriving now!` : 
                    `Your bus will arrive in ${etaMinutes} minutes`,
                icon: '/icons/bus-arriving.png'
            };

            const data = {
                type: 'eta_update',
                bus_id: busId,
                stop_id: stopId,
                eta_minutes: etaMinutes.toString()
            };

            await this.sendMulticastNotification(userTokens, notification, data);

            // Log notification for analytics
            await this.logNotification({
                type: 'eta_update',
                recipients: passengerIds.length,
                bus_id: busId,
                stop_id: stopId,
                eta_minutes: etaMinutes
            });

        } catch (error) {
            console.error('Error sending ETA notification:', error);
        }
    }

    // Send service disruption alerts
    async sendServiceAlert(routeId, alertType, message, severity = 'medium') {
        try {
            // Get all users subscribed to this route
            const subscriptionsSnapshot = await db.collection('route_subscriptions')
                .where('route_id', '==', routeId)
                .where('alerts_enabled', '==', true)
                .get();

            if (subscriptionsSnapshot.empty) {
                console.log(`No subscribers for route ${routeId} alerts`);
                return;
            }

            const userTokens = subscriptionsSnapshot.docs
                .map(doc => doc.data().fcm_token)
                .filter(token => token);

            if (userTokens.length === 0) {
                console.log('No valid FCM tokens for service alert');
                return;
            }

            const notification = {
                title: this.getAlertTitle(alertType, severity),
                body: message,
                icon: this.getAlertIcon(alertType, severity)
            };

            const data = {
                type: 'service_alert',
                alert_type: alertType,
                route_id: routeId,
                severity: severity
            };

            await this.sendMulticastNotification(userTokens, notification, data);

            // Store alert in database for history
            await db.collection('service_alerts').add({
                route_id: routeId,
                alert_type: alertType,
                message: message,
                severity: severity,
                recipients_count: userTokens.length,
                created_at: admin.firestore.FieldValue.serverTimestamp()
            });

            console.log(`Service alert sent to ${userTokens.length} subscribers`);

        } catch (error) {
            console.error('Error sending service alert:', error);
        }
    }

    // Send delay notifications
    async sendDelayNotification(busId, routeId, delayMinutes, reason = '') {
        try {
            const subscriptionsSnapshot = await db.collection('passenger_subscriptions')
                .where('bus_id', '==', busId)
                .where('delay_notifications', '==', true)
                .get();

            const userTokens = subscriptionsSnapshot.docs
                .map(doc => doc.data().fcm_token)
                .filter(token => token);

            if (userTokens.length === 0) {
                return;
            }

            const notification = {
                title: `Bus ${busId} Delayed`,
                body: `Your bus is running ${delayMinutes} minutes late${reason ? `. ${reason}` : ''}`,
                icon: '/icons/bus-delayed.png'
            };

            const data = {
                type: 'delay_notification',
                bus_id: busId,
                route_id: routeId,
                delay_minutes: delayMinutes.toString(),
                reason: reason
            };

            await this.sendMulticastNotification(userTokens, notification, data);

            await this.logNotification({
                type: 'delay_notification',
                recipients: userTokens.length,
                bus_id: busId,
                delay_minutes: delayMinutes,
                reason: reason
            });

        } catch (error) {
            console.error('Error sending delay notification:', error);
        }
    }

    // Send emergency notifications
    async sendEmergencyNotification(message, scope = 'all') {
        try {
            let userTokens = [];

            if (scope === 'all') {
                // Send to all registered users
                const usersSnapshot = await db.collection('passengers')
                    .where('notifications_enabled', '==', true)
                    .get();

                userTokens = usersSnapshot.docs
                    .map(doc => doc.data().fcm_token)
                    .filter(token => token);

            } else if (scope.startsWith('route:')) {
                // Send to specific route subscribers
                const routeId = scope.split(':')[1];
                const subscriptionsSnapshot = await db.collection('route_subscriptions')
                    .where('route_id', '==', routeId)
                    .get();

                userTokens = subscriptionsSnapshot.docs
                    .map(doc => doc.data().fcm_token)
                    .filter(token => token);
            }

            const notification = {
                title: '🚨 Emergency Alert',
                body: message,
                icon: '/icons/emergency.png'
            };

            const data = {
                type: 'emergency',
                priority: 'high',
                scope: scope
            };

            // Send in batches of 500 (FCM limit)
            const batches = this.chunkArray(userTokens, 500);
            
            for (const batch of batches) {
                await this.sendMulticastNotification(batch, notification, data);
            }

            // Log emergency notification
            await db.collection('emergency_notifications').add({
                message: message,
                scope: scope,
                recipients_count: userTokens.length,
                created_at: admin.firestore.FieldValue.serverTimestamp()
            });

            console.log(`Emergency notification sent to ${userTokens.length} users`);

        } catch (error) {
            console.error('Error sending emergency notification:', error);
        }
    }

    // Subscribe user to notifications
    async subscribeUser(userId, subscriptionData) {
        try {
            const subscriptionDoc = {
                passenger_id: userId,
                fcm_token: subscriptionData.fcm_token,
                bus_id: subscriptionData.bus_id,
                stop_id: subscriptionData.stop_id,
                route_id: subscriptionData.route_id,
                notifications_enabled: true,
                eta_notifications: subscriptionData.eta_notifications !== false,
                delay_notifications: subscriptionData.delay_notifications !== false,
                alerts_enabled: subscriptionData.alerts_enabled !== false,
                created_at: admin.firestore.FieldValue.serverTimestamp()
            };

            await db.collection('passenger_subscriptions').add(subscriptionDoc);
            console.log(`User ${userId} subscribed to notifications`);

        } catch (error) {
            console.error('Error subscribing user:', error);
            throw error;
        }
    }

    // Unsubscribe user from notifications
    async unsubscribeUser(userId, subscriptionType = 'all') {
        try {
            let query = db.collection('passenger_subscriptions')
                .where('passenger_id', '==', userId);

            const snapshot = await query.get();
            
            if (subscriptionType === 'all') {
                // Remove all subscriptions
                const batch = db.batch();
                snapshot.docs.forEach(doc => {
                    batch.delete(doc.ref);
                });
                await batch.commit();
            } else {
                // Update specific subscription settings
                const batch = db.batch();
                snapshot.docs.forEach(doc => {
                    const updateData = {};
                    updateData[`${subscriptionType}_notifications`] = false;
                    batch.update(doc.ref, updateData);
                });
                await batch.commit();
            }

            console.log(`User ${userId} unsubscribed from ${subscriptionType} notifications`);

        } catch (error) {
            console.error('Error unsubscribing user:', error);
            throw error;
        }
    }

    // Handle failed notification tokens (cleanup invalid tokens)
    async handleFailedTokens(responses, tokens) {
        try {
            const failedTokens = [];
            
            responses.forEach((response, index) => {
                if (!response.success) {
                    const error = response.error;
                    if (error.code === 'messaging/invalid-registration-token' ||
                        error.code === 'messaging/registration-token-not-registered') {
                        failedTokens.push(tokens[index]);
                    }
                }
            });

            if (failedTokens.length > 0) {
                // Remove invalid tokens from database
                for (const token of failedTokens) {
                    await this.removeInvalidToken(token);
                }
                console.log(`Removed ${failedTokens.length} invalid tokens`);
            }

        } catch (error) {
            console.error('Error handling failed tokens:', error);
        }
    }

    // Remove invalid FCM token from database
    async removeInvalidToken(token) {
        try {
            const subscriptionsSnapshot = await db.collection('passenger_subscriptions')
                .where('fcm_token', '==', token)
                .get();

            const batch = db.batch();
            subscriptionsSnapshot.docs.forEach(doc => {
                batch.delete(doc.ref);
            });
            
            await batch.commit();

        } catch (error) {
            console.error('Error removing invalid token:', error);
        }
    }

    // Get notification titles based on type and severity
    getAlertTitle(alertType, severity) {
        const titles = {
            service_disruption: {
                low: 'Service Notice',
                medium: 'Service Alert',
                high: '⚠️ Service Disruption'
            },
            route_change: {
                low: 'Route Update',
                medium: 'Route Change',
                high: '⚠️ Major Route Change'
            },
            schedule_change: {
                low: 'Schedule Update',
                medium: 'Schedule Change', 
                high: '⚠️ Schedule Disruption'
            }
        };

        return titles[alertType]?.[severity] || 'Transport Alert';
    }

    // Get notification icons based on type and severity
    getAlertIcon(alertType, severity) {
        const icons = {
            service_disruption: '/icons/service-disruption.png',
            route_change: '/icons/route-change.png',
            schedule_change: '/icons/schedule-change.png',
            delay: '/icons/bus-delayed.png',
            emergency: '/icons/emergency.png'
        };

        return icons[alertType] || '/icons/notification-default.png';
    }

    // Log notification for analytics
    async logNotification(notificationData) {
        try {
            await db.collection('notification_logs').add({
                ...notificationData,
                timestamp: admin.firestore.FieldValue.serverTimestamp()
            });
        } catch (error) {
            console.error('Error logging notification:', error);
        }
    }

    // Utility function to chunk array into smaller arrays
    chunkArray(array, size) {
        const chunks = [];
        for (let i = 0; i < array.length; i += size) {
            chunks.push(array.slice(i, i + size));
        }
        return chunks;
    }

    // Send scheduled notifications (called by cron job)
    async sendScheduledNotifications() {
        try {
            const now = new Date();
            
            // Get scheduled notifications that are due
            const scheduledSnapshot = await db.collection('scheduled_notifications')
                .where('send_time', '<=', now)
                .where('sent', '==', false)
                .get();

            for (const doc of scheduledSnapshot.docs) {
                const notification = doc.data();
                
                try {
                    await this.sendMulticastNotification(
                        notification.user_tokens,
                        {
                            title: notification.title,
                            body: notification.body,
                            icon: notification.icon
                        },
                        notification.data || {}
                    );

                    // Mark as sent
                    await doc.ref.update({
                        sent: true,
                        sent_at: admin.firestore.FieldValue.serverTimestamp()
                    });

                    console.log(`Sent scheduled notification: ${notification.title}`);

                } catch (error) {
                    console.error(`Error sending scheduled notification ${doc.id}:`, error);
                    
                    // Mark as failed
                    await doc.ref.update({
                        failed: true,
                        error_message: error.message,
                        failed_at: admin.firestore.FieldValue.serverTimestamp()
                    });
                }
            }

        } catch (error) {
            console.error('Error processing scheduled notifications:', error);
        }
    }

    // Clean up old notification logs
    async cleanupOldLogs(daysToKeep = 30) {
        try {
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

            const oldLogsSnapshot = await db.collection('notification_logs')
                .where('timestamp', '<', cutoffDate)
                .limit(1000)
                .get();

            if (!oldLogsSnapshot.empty) {
                const batch = db.batch();
                oldLogsSnapshot.docs.forEach(doc => {
                    batch.delete(doc.ref);
                });
                await batch.commit();

                console.log(`Cleaned up ${oldLogsSnapshot.size} old notification logs`);
            }

        } catch (error) {
            console.error('Error cleaning up notification logs:', error);
        }
    }
}

module.exports = new NotificationService();
