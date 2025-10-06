// Business Metrics Dashboard
class BusinessMetricsManager {
    constructor() {
        this.db = firebase.firestore();
        this.metricsData = null;
    }
    
    initialize() {
        console.log('🚀 Initializing Business Metrics Manager...');
        this.loadBusinessMetrics();
        this.setupRealtimeListeners();
    }

    async loadBusinessMetrics() {
        try {
            console.log('Loading business metrics...');
            
            // Get all passengers
            const passengersSnapshot = await this.db.collection('passengers').get();
            const passengers = passengersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            
            // Get all bookings
            const bookingsSnapshot = await this.db.collection('bookings').get();
            const bookings = bookingsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            
            // Get all feedback
            const feedbackSnapshot = await this.db.collection('feedback').get();
            const feedback = feedbackSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            
            // Calculate metrics
            this.calculateAndDisplayMetrics(passengers, bookings, feedback);
            
        } catch (error) {
            console.error('Error loading business metrics:', error);
        }
    }

    calculateAndDisplayMetrics(passengers, bookings, feedback) {
        console.log('📊 Calculating metrics for:', passengers.length, 'passengers,', bookings.length, 'bookings');
        
        // Total Passengers
        const totalPassengers = passengers.length;
        const totalPassengersEl = document.getElementById('totalPassengersMetric');
        if (totalPassengersEl) totalPassengersEl.textContent = totalPassengers.toLocaleString();
        
        // Total Revenue
        const totalRevenue = bookings.reduce((sum, b) => sum + (b.amount || 0), 0);
        const totalRevenueEl = document.getElementById('totalRevenueMetric');
        if (totalRevenueEl) totalRevenueEl.textContent = `₹${totalRevenue.toLocaleString()}`;
        
        // Average CLV
        const avgCLV = passengers.length > 0 ? 
            passengers.reduce((sum, p) => sum + (p.clv || 0), 0) / passengers.length : 0;
        const avgCLVEl = document.getElementById('avgCLVMetric');
        if (avgCLVEl) avgCLVEl.textContent = `₹${Math.round(avgCLV).toLocaleString()}`;
        
        // NPS Score
        const promoters = feedback.filter(f => f.npsCategory === 'Promoter').length;
        const passives = feedback.filter(f => f.npsCategory === 'Passive').length;
        const detractors = feedback.filter(f => f.npsCategory === 'Detractor').length;
        const totalFeedback = feedback.length || 1;
        const npsScore = Math.round(((promoters - detractors) / totalFeedback) * 100);
        const npsScoreEl = document.getElementById('npsScoreMetric');
        if (npsScoreEl) npsScoreEl.textContent = npsScore;
        
        // NPS Category
        const npsCategoryEl = document.getElementById('npsCategory');
        if (npsCategoryEl) {
            if (npsScore > 50) npsCategoryEl.textContent = 'Excellent';
            else if (npsScore > 0) npsCategoryEl.textContent = 'Good';
            else if (npsScore > -50) npsCategoryEl.textContent = 'Poor';
            else npsCategoryEl.textContent = 'Critical';
        }
        
        // RFM Segmentation
        const rfmSegments = {
            vip: passengers.filter(p => p.rfmScore?.segment === 'VIP').length,
            regular: passengers.filter(p => p.rfmScore?.segment === 'Regular').length,
            normal: passengers.filter(p => p.rfmScore?.segment === 'Normal').length,
            atRisk: passengers.filter(p => p.rfmScore?.segment === 'At-Risk').length,
            lost: passengers.filter(p => p.rfmScore?.segment === 'Lost').length,
            new: passengers.filter(p => p.rfmScore?.segment === 'New' || !p.rfmScore).length
        };
        
        const vipCountEl = document.getElementById('vipCount');
        const regularCountEl = document.getElementById('regularCount');
        const normalCountEl = document.getElementById('normalCount');
        const atRiskCountEl = document.getElementById('atRiskCount');
        const lostCountEl = document.getElementById('lostCount');
        const newCountEl = document.getElementById('newCount');
        
        if (vipCountEl) vipCountEl.textContent = rfmSegments.vip;
        if (regularCountEl) regularCountEl.textContent = rfmSegments.regular;
        if (normalCountEl) normalCountEl.textContent = rfmSegments.normal;
        if (atRiskCountEl) atRiskCountEl.textContent = rfmSegments.atRisk;
        if (lostCountEl) lostCountEl.textContent = rfmSegments.lost;
        if (newCountEl) newCountEl.textContent = rfmSegments.new;
        
        // Lifecycle Stages
        const lifecycleStages = {
            prospect: passengers.filter(p => p.lifecycleStage === 'prospect').length,
            registered: passengers.filter(p => p.lifecycleStage === 'registered').length,
            customer: passengers.filter(p => p.lifecycleStage === 'customer').length,
            loyal: passengers.filter(p => p.lifecycleStage === 'loyal').length
        };
        
        const prospectCountEl = document.getElementById('prospectCount');
        const registeredCountEl = document.getElementById('registeredCount');
        const customerCountEl = document.getElementById('customerCount');
        const loyalCountEl = document.getElementById('loyalCount');
        
        if (prospectCountEl) prospectCountEl.textContent = lifecycleStages.prospect;
        if (registeredCountEl) registeredCountEl.textContent = lifecycleStages.registered;
        if (customerCountEl) customerCountEl.textContent = lifecycleStages.customer;
        if (loyalCountEl) loyalCountEl.textContent = lifecycleStages.loyal;
        
        // Conversion and Loyalty Rates
        const conversionRate = totalPassengers > 0 ? 
            ((lifecycleStages.customer + lifecycleStages.loyal) / totalPassengers * 100).toFixed(1) : 0;
        const loyaltyRate = totalPassengers > 0 ? 
            (lifecycleStages.loyal / totalPassengers * 100).toFixed(1) : 0;
            
        const conversionRateEl = document.getElementById('conversionRate');
        const loyaltyRateEl = document.getElementById('loyaltyRate');
        
        if (conversionRateEl) conversionRateEl.textContent = `${conversionRate}%`;
        if (loyaltyRateEl) loyaltyRateEl.textContent = `${loyaltyRate}%`;
        
        // Channel Performance
        const channels = {
            mobile: bookings.filter(b => b.channel === 'mobile').length,
            website: bookings.filter(b => b.channel === 'website' || b.channel === 'web').length,
            call: bookings.filter(b => b.channel === 'call' || b.channel === 'phone').length,
            referral: bookings.filter(b => b.channel === 'referral').length
        };
        
        const totalBookings = bookings.length || 1;
        
        const mobileChannelEl = document.getElementById('mobileChannel');
        const websiteChannelEl = document.getElementById('websiteChannel');
        const callChannelEl = document.getElementById('callChannel');
        const referralChannelEl = document.getElementById('referralChannel');
        
        if (mobileChannelEl) mobileChannelEl.textContent = channels.mobile;
        if (websiteChannelEl) websiteChannelEl.textContent = channels.website;
        if (callChannelEl) callChannelEl.textContent = channels.call;
        if (referralChannelEl) referralChannelEl.textContent = channels.referral;
        
        // Channel percentages and progress bars
        const mobilePercent = (channels.mobile / totalBookings * 100).toFixed(1);
        const websitePercent = (channels.website / totalBookings * 100).toFixed(1);
        const callPercent = (channels.call / totalBookings * 100).toFixed(1);
        const referralPercent = (channels.referral / totalBookings * 100).toFixed(1);
        
        const mobilePercentEl = document.getElementById('mobilePercent');
        const websitePercentEl = document.getElementById('websitePercent');
        const callPercentEl = document.getElementById('callPercent');
        const referralPercentEl = document.getElementById('referralPercent');
        
        if (mobilePercentEl) mobilePercentEl.textContent = `${mobilePercent}%`;
        if (websitePercentEl) websitePercentEl.textContent = `${websitePercent}%`;
        if (callPercentEl) callPercentEl.textContent = `${callPercent}%`;
        if (referralPercentEl) referralPercentEl.textContent = `${referralPercent}%`;
        
        const mobileProgressEl = document.getElementById('mobileProgress');
        const websiteProgressEl = document.getElementById('websiteProgress');
        const callProgressEl = document.getElementById('callProgress');
        const referralProgressEl = document.getElementById('referralProgress');
        
        if (mobileProgressEl) mobileProgressEl.style.width = `${mobilePercent}%`;
        if (websiteProgressEl) websiteProgressEl.style.width = `${websitePercent}%`;
        if (callProgressEl) callProgressEl.style.width = `${callPercent}%`;
        if (referralProgressEl) referralProgressEl.style.width = `${referralPercent}%`;
        
        // NPS Breakdown
        const promotersCountEl = document.getElementById('promotersCount');
        const passivesCountEl = document.getElementById('passivesCount');
        const detractorsCountEl = document.getElementById('detractorsCount');
        
        if (promotersCountEl) promotersCountEl.textContent = promoters;
        if (passivesCountEl) passivesCountEl.textContent = passives;
        if (detractorsCountEl) detractorsCountEl.textContent = detractors;
        
        // Top Passengers by CLV
        this.displayTopPassengers(passengers);
        
        console.log('✅ Metrics displayed successfully!');
    }

    displayTopPassengers(passengers) {
        const tbody = document.getElementById('topCustomersBody');
        if (!tbody) {
            console.warn('Top customers table not found');
            return;
        }
        
        const topPassengers = passengers
            .filter(p => p.clv && p.clv > 0)
            .sort((a, b) => (b.clv || 0) - (a.clv || 0))
            .slice(0, 10);
        
        if (topPassengers.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="padding: 20px; text-align: center; color: #666;">No customer data available yet. Generate sample data to see results.</td></tr>';
            return;
        }
        
        const html = topPassengers.map((p, index) => {
            const lastBooking = p.lastBookingDate ? new Date(p.lastBookingDate).toLocaleDateString() : 'Never';
            const avgSpend = p.totalBookings > 0 ? (p.clv / p.totalBookings).toFixed(0) : 0;
            const segment = p.rfmScore?.segment || 'New';
            
            // Segment colors
            const segmentColors = {
                'VIP': '#ffd700',
                'Regular': '#28a745',
                'Normal': '#17a2b8',
                'At-Risk': '#ffc107',
                'Lost': '#dc3545',
                'New': '#6c757d'
            };
            
            return `
                <tr style="border-bottom: 1px solid #eee;">
                    <td style="padding: 12px; font-weight: bold; color: #667eea;">#${index + 1}</td>
                    <td style="padding: 12px;">
                        <div style="font-weight: 600;">${p.name || 'Anonymous'}</div>
                        <div style="font-size: 0.85rem; color: #666;">${p.email || 'No email'}</div>
                    </td>
                    <td style="padding: 12px; font-weight: bold; color: #667eea;">₹${Math.round(p.clv || 0).toLocaleString()}</td>
                    <td style="padding: 12px; text-align: center;">${p.totalBookings || 0}</td>
                    <td style="padding: 12px; text-align: center;">₹${avgSpend}</td>
                    <td style="padding: 12px;">
                        <span style="padding: 4px 12px; background: ${segmentColors[segment]}20; color: ${segmentColors[segment]}; border-radius: 12px; font-size: 0.85rem; font-weight: 600;">
                            ${segment}
                        </span>
                    </td>
                    <td style="padding: 12px; color: #666;">${lastBooking}</td>
                </tr>
            `;
        }).join('');
        
        tbody.innerHTML = html;
    }

    setupRealtimeListeners() {
        // Listen for new feedback
        this.db.collection('feedback').onSnapshot(() => {
            console.log('Feedback updated, refreshing metrics...');
            this.loadBusinessMetrics();
        });
        
        // Listen for new bookings
        this.db.collection('bookings').onSnapshot(() => {
            console.log('Bookings updated, refreshing metrics...');
            this.loadBusinessMetrics();
        });
    }
}

// Global function to refresh metrics
function refreshBusinessMetrics() {
    if (window.businessMetricsManager) {
        window.businessMetricsManager.loadBusinessMetrics();
        showNotification('Business metrics refreshed!', 'success');
    }
}

// Global function to export business report
function exportBusinessReport() {
    if (!window.businessMetricsManager) {
        alert('Please wait for metrics to load first.');
        return;
    }
    
    // Create CSV content
    let csvContent = "Mumbai Transport - Business Metrics Report\n";
    csvContent += "Generated: " + new Date().toLocaleString() + "\n\n";
    
    // Get current values
    const totalPassengers = document.getElementById('totalPassengersMetric')?.textContent || '0';
    const totalRevenue = document.getElementById('totalRevenueMetric')?.textContent || '₹0';
    const avgCLV = document.getElementById('avgCLVMetric')?.textContent || '₹0';
    const npsScore = document.getElementById('npsScoreMetric')?.textContent || '0';
    
    csvContent += "SUMMARY METRICS\n";
    csvContent += `Total Passengers,${totalPassengers}\n`;
    csvContent += `Total Revenue,${totalRevenue}\n`;
    csvContent += `Average CLV,${avgCLV}\n`;
    csvContent += `NPS Score,${npsScore}\n\n`;
    
    csvContent += "CUSTOMER LIFECYCLE\n";
    csvContent += `Prospects,${document.getElementById('prospectCount')?.textContent || '0'}\n`;
    csvContent += `Registered,${document.getElementById('registeredCount')?.textContent || '0'}\n`;
    csvContent += `Customers,${document.getElementById('customerCount')?.textContent || '0'}\n`;
    csvContent += `Loyal,${document.getElementById('loyalCount')?.textContent || '0'}\n\n`;
    
    csvContent += "RFM SEGMENTATION\n";
    csvContent += `VIP,${document.getElementById('vipCount')?.textContent || '0'}\n`;
    csvContent += `Regular,${document.getElementById('regularCount')?.textContent || '0'}\n`;
    csvContent += `Normal,${document.getElementById('normalCount')?.textContent || '0'}\n`;
    csvContent += `At Risk,${document.getElementById('atRiskCount')?.textContent || '0'}\n`;
    csvContent += `Lost,${document.getElementById('lostCount')?.textContent || '0'}\n`;
    csvContent += `New,${document.getElementById('newCount')?.textContent || '0'}\n\n`;
    
    csvContent += "NPS BREAKDOWN\n";
    csvContent += `Promoters,${document.getElementById('promotersCount')?.textContent || '0'}\n`;
    csvContent += `Passives,${document.getElementById('passivesCount')?.textContent || '0'}\n`;
    csvContent += `Detractors,${document.getElementById('detractorsCount')?.textContent || '0'}\n`;
    
    // Create download
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `business_metrics_${Date.now()}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showNotification('Business report exported successfully!', 'success');
}

// Initialize when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    console.log('📊 Business Metrics script loaded');
    // Don't auto-initialize, wait for section to be visible
});

// Make refreshBusinessMetrics available globally
window.refreshBusinessMetrics = refreshBusinessMetrics;
window.exportBusinessReport = exportBusinessReport;
