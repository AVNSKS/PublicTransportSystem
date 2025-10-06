// Sample Data Generator for Testing Business Metrics
// Use this to populate your Firebase with sample data for presentation

class SampleDataGenerator {
    constructor() {
        this.db = firebase.firestore();
    }

    async generateAllSampleData() {
        console.log('🚀 Starting sample data generation...');
        
        try {
            // Generate passengers
            await this.generatePassengers();
            
            // Generate bookings
            await this.generateBookings();
            
            // Generate feedback
            await this.generateFeedback();
            
            console.log('✅ Sample data generation complete!');
            alert('✅ Sample data generated successfully!\n\nCheck your Firebase console to see:\n- 50 passengers\n- 200 bookings\n- 100 feedback entries\n\nRefresh the admin dashboard to see the metrics!');
        } catch (error) {
            console.error('Error generating sample data:', error);
            alert('❌ Error generating sample data. Check console for details.');
        }
    }

    async generatePassengers() {
        console.log('Creating sample passengers...');
        
        const firstNames = ['Raj', 'Priya', 'Amit', 'Sneha', 'Arjun', 'Neha', 'Vikram', 'Pooja', 'Rahul', 'Kavya'];
        const lastNames = ['Sharma', 'Patel', 'Singh', 'Mehta', 'Gupta', 'Reddy', 'Kumar', 'Shah', 'Verma', 'Joshi'];
        const loyaltyTiers = ['bronze', 'silver', 'gold', 'platinum'];
        const lifecycleStages = ['registered', 'customer', 'loyal'];
        const rfmSegments = ['VIP', 'Regular', 'Normal', 'At-Risk', 'New'];

        const batch = this.db.batch();
        
        for (let i = 0; i < 50; i++) {
            const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
            const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
            const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i}@example.com`;
            const phone = `98${String(Math.floor(Math.random() * 100000000)).padStart(8, '0')}`;
            
            const passengerRef = this.db.collection('passengers').doc(`passenger_${i}`);
            
            const recency = Math.floor(Math.random() * 200);
            const frequency = Math.floor(Math.random() * 30) + 1;
            const monetary = Math.floor(Math.random() * 20000) + 500;
            
            const passenger = {
                uid: `passenger_${i}`,
                name: `${firstName} ${lastName}`,
                email: email,
                phone: phone,
                emailHash: await this.hashString(email),
                phoneHash: await this.hashString(phone),
                registrationDate: this.getRandomDate(90),
                lifecycleStage: lifecycleStages[Math.floor(Math.random() * lifecycleStages.length)],
                loyaltyTier: loyaltyTiers[Math.floor(Math.random() * loyaltyTiers.length)],
                rfmScore: {
                    recency: recency,
                    frequency: frequency,
                    monetary: monetary,
                    segment: rfmSegments[Math.floor(Math.random() * rfmSegments.length)]
                },
                clv: Math.floor((monetary / frequency) * frequency * 1.5),
                totalSpent: monetary,
                totalBookings: frequency,
                referralCode: `MRT${Date.now().toString(36).toUpperCase()}${i}`,
                referredBy: null,
                lastActivityDate: this.getRandomDate(recency),
                lastBookingDate: this.getRandomDate(recency)
            };
            
            batch.set(passengerRef, passenger);
        }
        
        await batch.commit();
        console.log('✅ 50 passengers created');
    }

    async generateBookings() {
        console.log('Creating sample bookings...');
        
        const stations = [
            'Churchgate', 'Marine Lines', 'Charni Road', 'Grant Road', 'Mumbai Central',
            'Mahalaxmi', 'Lower Parel', 'Elphinstone Road', 'Dadar', 'Matunga',
            'Sion', 'Kurla', 'Ghatkopar', 'Vikhroli', 'Bhandup', 'Thane'
        ];
        
        const channels = ['web', 'mobile', 'counter'];
        const statuses = ['completed', 'confirmed'];
        
        const batch = this.db.batch();
        
        for (let i = 0; i < 200; i++) {
            const from = stations[Math.floor(Math.random() * stations.length)];
            let to = stations[Math.floor(Math.random() * stations.length)];
            while (to === from) {
                to = stations[Math.floor(Math.random() * stations.length)];
            }
            
            const bookingRef = this.db.collection('bookings').doc();
            
            const booking = {
                passengerId: `passenger_${Math.floor(Math.random() * 50)}`,
                fromStation: from,
                toStation: to,
                from: from,
                to: to,
                route: `${from} → ${to}`,
                amount: Math.floor(Math.random() * 50) + 15,
                bookingDate: this.getRandomDate(60),
                journeyDate: this.getRandomDate(60),
                status: statuses[Math.floor(Math.random() * statuses.length)],
                channel: channels[Math.floor(Math.random() * channels.length)],
                ticketId: `MR${Date.now().toString(36).toUpperCase()}${i}`,
                priority: Math.floor(Math.random() * 4) + 1,
                loyaltyTier: ['bronze', 'silver', 'gold', 'platinum'][Math.floor(Math.random() * 4)],
                rfmSegment: ['VIP', 'Regular', 'Normal'][Math.floor(Math.random() * 3)]
            };
            
            batch.set(bookingRef, booking);
        }
        
        await batch.commit();
        console.log('✅ 200 bookings created');
    }

    async generateFeedback() {
        console.log('Creating sample feedback...');
        
        const comments = [
            'Great service! Very punctual.',
            'Clean trains and friendly staff.',
            'Could be better. Long waiting times.',
            'Excellent experience overall.',
            'Need more trains during peak hours.',
            'Very satisfied with the booking process.',
            'Train was overcrowded.',
            'Smooth journey, no complaints.',
            'Good connectivity and timing.',
            'App is very user-friendly.'
        ];
        
        const batch = this.db.batch();
        
        for (let i = 0; i < 100; i++) {
            const npsScore = Math.floor(Math.random() * 11); // 0-10
            let npsCategory = 'Detractor';
            if (npsScore >= 9) npsCategory = 'Promoter';
            else if (npsScore >= 7) npsCategory = 'Passive';
            
            const feedbackRef = this.db.collection('feedback').doc();
            
            const feedback = {
                passengerId: `passenger_${Math.floor(Math.random() * 50)}`,
                bookingId: `booking_${Math.floor(Math.random() * 200)}`,
                journeyId: `journey_${i}`,
                npsScore: npsScore,
                npsCategory: npsCategory,
                journeyRating: Math.floor(Math.random() * 5) + 1,
                comments: comments[Math.floor(Math.random() * comments.length)],
                feedbackDate: this.getRandomDate(30),
                submittedAt: this.getRandomDate(30)
            };
            
            batch.set(feedbackRef, feedback);
        }
        
        await batch.commit();
        console.log('✅ 100 feedback entries created');
    }

    async hashString(str) {
        const encoder = new TextEncoder();
        const data = encoder.encode(str.toLowerCase().trim());
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    getRandomDate(daysAgo) {
        const now = new Date();
        const randomDays = Math.floor(Math.random() * daysAgo);
        const date = new Date(now.getTime() - (randomDays * 24 * 60 * 60 * 1000));
        return firebase.firestore.Timestamp.fromDate(date);
    }
}

// Initialize and expose globally
let sampleDataGenerator = null;

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (typeof firebase !== 'undefined' && firebase.apps.length > 0) {
            sampleDataGenerator = new SampleDataGenerator();
            window.sampleDataGenerator = sampleDataGenerator;
            console.log('📊 Sample Data Generator ready! Call generateAllSampleData() to populate database.');
        }
    }, 2000);
});

// Global function
function generateAllSampleData() {
    if (window.sampleDataGenerator) {
        const confirm = window.confirm(
            '⚠️ This will generate:\n' +
            '- 50 sample passengers\n' +
            '- 200 sample bookings\n' +
            '- 100 sample feedback entries\n\n' +
            'Continue?'
        );
        
        if (confirm) {
            window.sampleDataGenerator.generateAllSampleData();
        }
    } else {
        alert('Sample Data Generator not initialized. Please wait a moment and try again.');
    }
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (typeof firebase !== 'undefined' && firebase.apps.length > 0) {
            window.sampleDataGenerator = new SampleDataGenerator();
            console.log('✅ Sample Data Generator initialized');
        } else {
            console.warn('⚠️ Firebase not ready, sample data generator will initialize later');
        }
    }, 1000);
});

// Make function globally available
window.generateAllSampleData = generateAllSampleData;
