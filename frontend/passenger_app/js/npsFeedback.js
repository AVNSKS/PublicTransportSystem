// NPS Feedback System
class NPSFeedbackManager {
    constructor() {
        this.db = firebase.firestore();
        this.setupFeedbackTriggers();
    }

    setupFeedbackTriggers() {
        // Listen for completed bookings to trigger feedback
        if (window.authManager && window.authManager.getCurrentUser()) {
            this.checkForPendingFeedback();
        }
    }

    async checkForPendingFeedback() {
        const user = window.authManager?.getCurrentUser();
        if (!user) return;

        try {
            // Get completed bookings without feedback
            const bookingsSnapshot = await this.db.collection('bookings')
                .where('passengerId', '==', user.uid)
                .where('status', '==', 'completed')
                .limit(5)
                .get();

            for (const doc of bookingsSnapshot.docs) {
                const booking = doc.data();
                const bookingId = doc.id;

                // Check if feedback already exists
                const feedbackSnapshot = await this.db.collection('feedback')
                    .where('bookingId', '==', bookingId)
                    .limit(1)
                    .get();

                if (feedbackSnapshot.empty) {
                    // Show feedback modal for this journey
                    this.showFeedbackModal(bookingId, booking);
                    break; // Only show one at a time
                }
            }
        } catch (error) {
            console.error('Error checking for pending feedback:', error);
        }
    }

    showFeedbackModal(bookingId, bookingData) {
        const modal = document.createElement('div');
        modal.className = 'modal';
        modal.id = 'npsFeedbackModal';
        modal.style.display = 'block';
        modal.innerHTML = `
            <div class="modal-content" style="max-width: 500px;">
                <div class="modal-header">
                    <h2>📊 How was your journey?</h2>
                    <span class="close" onclick="this.closest('.modal').remove()">&times;</span>
                </div>
                <div class="modal-body" style="padding: 30px;">
                    <p style="text-align: center; color: #666; margin-bottom: 20px;">
                        Route: <strong>${bookingData.from} → ${bookingData.to}</strong>
                    </p>
                    
                    <div class="nps-question" style="margin-bottom: 25px;">
                        <p style="text-align: center; font-size: 16px; margin-bottom: 15px;">
                            <strong>How likely are you to recommend Mumbai Railway to a friend?</strong>
                        </p>
                        <div class="nps-scale" style="display: flex; justify-content: center; gap: 8px; flex-wrap: wrap;">
                            ${[...Array(11)].map((_, i) => `
                                <button class="nps-button" data-score="${i}" style="
                                    width: 45px;
                                    height: 45px;
                                    border: 2px solid #ddd;
                                    border-radius: 8px;
                                    background: white;
                                    cursor: pointer;
                                    font-size: 16px;
                                    font-weight: 600;
                                    transition: all 0.3s;
                                " onmouseover="this.style.borderColor='#667eea'" 
                                   onmouseout="if(!this.classList.contains('selected')) this.style.borderColor='#ddd'"
                                   onclick="selectNPSScore(${i}, this)">${i}</button>
                            `).join('')}
                        </div>
                        <div style="display: flex; justify-content: space-between; margin-top: 10px; font-size: 12px; color: #999;">
                            <span>Not at all likely</span>
                            <span>Extremely likely</span>
                        </div>
                    </div>
                    
                    <div class="feedback-text" style="margin-bottom: 20px;">
                        <label style="display: block; margin-bottom: 8px; font-weight: 600;">
                            Additional Comments (Optional):
                        </label>
                        <textarea id="feedbackComments" rows="4" style="
                            width: 100%;
                            padding: 10px;
                            border: 2px solid #ddd;
                            border-radius: 8px;
                            font-family: inherit;
                            font-size: 14px;
                            resize: vertical;
                        " placeholder="Tell us about your experience..."></textarea>
                    </div>
                    
                    <div class="journey-rating" style="margin-bottom: 20px;">
                        <label style="display: block; margin-bottom: 8px; font-weight: 600;">
                            Rate your journey:
                        </label>
                        <div class="star-rating" style="font-size: 32px; text-align: center;">
                            ${[1, 2, 3, 4, 5].map(i => `
                                <span class="star" data-rating="${i}" style="cursor: pointer; color: #ddd;" 
                                      onmouseover="highlightStars(${i})" 
                                      onmouseout="resetStars()" 
                                      onclick="selectRating(${i})">★</span>
                            `).join('')}
                        </div>
                    </div>
                    
                    <button id="submitFeedbackBtn" class="submit-btn" style="
                        width: 100%;
                        padding: 14px;
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        color: white;
                        border: none;
                        border-radius: 8px;
                        font-size: 16px;
                        font-weight: 600;
                        cursor: pointer;
                        opacity: 0.5;
                        pointer-events: none;
                    " onclick="submitNPSFeedback('${bookingId}', '${bookingData.passengerId}')">
                        Submit Feedback
                    </button>
                    
                    <p style="text-align: center; margin-top: 15px;">
                        <small style="color: #999;">
                            <a href="#" onclick="this.closest('.modal').remove(); return false;" 
                               style="color: #667eea; text-decoration: none;">
                                Skip for now
                            </a>
                        </small>
                    </p>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        // Add global functions for this modal
        window.selectedNPSScore = null;
        window.selectedJourneyRating = 0;

        window.selectNPSScore = (score, button) => {
            window.selectedNPSScore = score;
            document.querySelectorAll('.nps-button').forEach(btn => {
                btn.classList.remove('selected');
                btn.style.borderColor = '#ddd';
                btn.style.background = 'white';
                btn.style.color = 'black';
            });
            button.classList.add('selected');
            button.style.borderColor = '#667eea';
            button.style.background = '#667eea';
            button.style.color = 'white';
            this.checkSubmitButton();
        };

        window.highlightStars = (rating) => {
            document.querySelectorAll('.star').forEach((star, index) => {
                star.style.color = index < rating ? '#ffd700' : '#ddd';
            });
        };

        window.resetStars = () => {
            document.querySelectorAll('.star').forEach((star, index) => {
                star.style.color = index < window.selectedJourneyRating ? '#ffd700' : '#ddd';
            });
        };

        window.selectRating = (rating) => {
            window.selectedJourneyRating = rating;
            window.highlightStars(rating);
            this.checkSubmitButton();
        };

        window.submitNPSFeedback = async (bookingId, passengerId) => {
            const self = this;
            if (window.selectedNPSScore === null) {
                showNotification('Please select an NPS score', 'error');
                return;
            }

            const comments = document.getElementById('feedbackComments').value;
            const journeyRating = window.selectedJourneyRating;

            try {
                showNotification('Submitting feedback...', 'info');

                const feedbackData = {
                    bookingId: bookingId,
                    passengerId: passengerId,
                    journeyId: bookingId,
                    npsScore: window.selectedNPSScore,
                    journeyRating: journeyRating,
                    comments: comments,
                    feedbackDate: firebase.firestore.FieldValue.serverTimestamp(),
                    submittedAt: firebase.firestore.FieldValue.serverTimestamp()
                };

                await self.db.collection('feedback').add(feedbackData);

                // Update booking status
                const bookingsSnapshot = await self.db.collection('bookings')
                    .where('passengerId', '==', passengerId)
                    .limit(1)
                    .get();

                if (!bookingsSnapshot.empty) {
                    await bookingsSnapshot.docs[0].ref.update({
                        feedbackSubmitted: true
                    });
                }

                showNotification('Thank you for your feedback! 🙏', 'success');
                document.getElementById('npsFeedbackModal').remove();

                // Track activity
                if (window.activityTracker) {
                    window.activityTracker.trackAction('feedback_submitted', {
                        npsScore: window.selectedNPSScore,
                        rating: journeyRating
                    });
                }
            } catch (error) {
                console.error('Error submitting feedback:', error);
                showNotification('Failed to submit feedback. Please try again.', 'error');
            }
        };
    }

    checkSubmitButton() {
        const submitBtn = document.getElementById('submitFeedbackBtn');
        if (submitBtn && window.selectedNPSScore !== null) {
            submitBtn.style.opacity = '1';
            submitBtn.style.pointerEvents = 'auto';
        }
    }

    // Call this after booking is completed
    triggerFeedbackAfterJourney(bookingId, bookingData) {
        // Show feedback modal 5 minutes after journey completion (simulated)
        setTimeout(() => {
            this.showFeedbackModal(bookingId, bookingData);
        }, 5000); // 5 seconds for demo (change to longer for production)
    }
}

// Initialize NPS Feedback Manager
let npsFeedbackManager = null;

document.addEventListener('DOMContentLoaded', () => {
    // Wait for Firebase to initialize
    setTimeout(() => {
        if (typeof firebase !== 'undefined' && window.authManager) {
            npsFeedbackManager = new NPSFeedbackManager();
            window.npsFeedbackManager = npsFeedbackManager;
        }
    }, 2000);
});
