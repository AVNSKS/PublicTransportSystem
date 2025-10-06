class AuthManager {
    constructor() {
        this.auth = firebase.auth();
        this.db = firebase.firestore();
        this.currentUser = null;
        // Pre-configured admin accounts (email and password)
        this.adminAccounts = [
            {
                email: 'sks2006@gmail.com',
                password: 'sks@2006',
                name: 'Super Admin'
            },
            {
                email: 'admin@mumbairailway.com',
                password: 'admin@123456',
                name: 'Railway Admin'
            },
            {
                email: 'transport.admin@mumbai.gov.in',
                password: 'transport@2024',
                name: 'Transport Admin'
            }
        ];
        
        // Extract admin emails from accounts
        this.adminEmails = this.adminAccounts.map(account => account.email.toLowerCase());
        this.initializeAuth();
        this.setupEventListeners();
    }

    initializeAuth() {
        // Check if user is authenticated via centralized login system
        const isAuthenticated = localStorage.getItem('isAuthenticated');
        const userRole = localStorage.getItem('userRole');
        const userEmail = localStorage.getItem('userEmail');
        
        console.log('🔐 Checking centralized auth:', { isAuthenticated, userRole, userEmail });
        
        // If NOT authenticated, redirect to centralized login
        if (isAuthenticated !== 'true') {
            console.log('❌ Not authenticated - redirecting to centralized login');
            window.location.href = '../../login.html';
            return; // Stop initialization
        }
        
        // If authenticated but not as passenger, clear auth and redirect to login
        if (userRole !== 'user') {
            console.log(`⚠️ User role is "${userRole}", not "user" - redirecting to login`);
            // Clear auth
            localStorage.removeItem('isAuthenticated');
            localStorage.removeItem('userRole');
            localStorage.removeItem('userName');
            localStorage.removeItem('userEmail');
            window.location.href = '../../login.html';
            return;
        }
        
        console.log('✅ User authenticated as passenger via centralized login');
        
        // Initialize activity tracker
        if (window.activityTracker && userEmail) {
            window.activityTracker.init(userEmail, userRole);
            window.activityTracker.trackPageView('Passenger App', window.location.href);
            console.log('📊 Activity tracker initialized for passenger app');
        }
        
        // Main app is already visible (no landing page to hide)
        const mainApp = document.getElementById('mainApp');
        if (mainApp) mainApp.style.display = 'block';
        
        // Set user info in UI
        const userName = document.getElementById('userName');
        const userProfile = document.getElementById('userProfile');
        
        if (userName && userEmail) {
            userName.textContent = userEmail;
        }
        if (userProfile) {
            userProfile.style.display = 'flex';
        }
        
        // Initialize passenger features
        this.initializePassengerFeatures();
        
        // Track all clicks and interactions
        this.setupActivityTracking();
        
        // Configure Firebase emulator for development (optional)
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            this.auth.useEmulator('http://127.0.0.1:9199');
            this.db.useEmulator('127.0.0.1', 8188);
        }

        // Set up auth state listener (optional - for Firebase integration)
        this.auth.onAuthStateChanged((user) => {
            console.log('Firebase auth state:', user ? user.email : 'No Firebase user');
            this.currentUser = user;
        });
    }

    setupEventListeners() {
        // Logout button
        document.getElementById('logoutBtn').addEventListener('click', () => {
            this.logout();
        });

        // Modal close buttons
        document.querySelectorAll('.close').forEach(closeBtn => {
            closeBtn.addEventListener('click', (e) => {
                const modal = e.target.closest('.modal');
                modal.style.display = 'none';
                modal.classList.remove('show');
            });
        });

        // Switch between login and signup
        document.getElementById('switchToSignup').addEventListener('click', (e) => {
            e.preventDefault();
            const loginModal = document.getElementById('loginModal');
            loginModal.style.display = 'none';
            loginModal.classList.remove('show');
            document.getElementById('signupModal').style.display = 'block';
        });

        document.getElementById('switchToLogin').addEventListener('click', (e) => {
            e.preventDefault();
            const signupModal = document.getElementById('signupModal');
            signupModal.style.display = 'none';
            signupModal.classList.remove('show');
            document.getElementById('loginModal').style.display = 'block';
        });

        // Form submissions
        document.getElementById('loginForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleLogin();
        });

        document.getElementById('signupForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleSignup();
        });

        // Close modal when clicking outside
        window.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                e.target.style.display = 'none';
            }
        });
    }

    showLoginModal() {
        const modal = document.getElementById('loginModal');
        modal.style.display = 'flex';
        modal.classList.add('show');
        // Clear form
        document.getElementById('loginForm').reset();
    }

    showSignupModal() {
        const modal = document.getElementById('signupModal');
        modal.style.display = 'flex';
        modal.classList.add('show');
        // Clear form
        document.getElementById('signupForm').reset();
    }

    async handleLogin() {
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;

        if (!email || !password) {
            showNotification('Please enter both email and password', 'error');
            return;
        }

        try {
            showNotification('Logging in...', 'info');
            
            // Special handling for admin accounts
            if (this.isAdminEmail(email)) {
                console.log('🔐 Admin email detected:', email);
                if (this.isValidAdminCredentials(email, password)) {
                    console.log('✅ Valid admin credentials');
                    // Create or sign in admin account
                    await this.handleAdminLogin(email, password);
                    return;
                } else {
                    console.log('❌ Invalid admin credentials');
                    showNotification('Invalid admin credentials. Access denied.', 'error');
                    return;
                }
            }
            
            console.log('👤 Regular user login attempt');
            const userCredential = await this.auth.signInWithEmailAndPassword(email, password);
            
            console.log('Login successful:', userCredential.user.email);
            
            // Close the modal immediately
            const loginModal = document.getElementById('loginModal');
            if (loginModal) {
                loginModal.style.display = 'none';
                loginModal.classList.remove('show');
                console.log('Login modal closed');
            }
            
            // Show success message
            showNotification(`Welcome back, ${userCredential.user.displayName || userCredential.user.email}!`, 'success');
            
            // Clear the form
            document.getElementById('loginForm').reset();
            
            // Force UI update immediately
            this.updateUI(userCredential.user);
            
            // Check if user is admin and redirect
            this.getUserRole(userCredential.user.uid).then(role => {
                console.log('🔍 Login Role Check:');
                console.log('User Email:', userCredential.user.email);
                console.log('User Role from DB:', role);
                console.log('Is Admin Email?', this.isAdminEmail(userCredential.user.email));
                
                if (role === 'admin') {
                    setTimeout(() => {
                        showNotification('Admin access granted! Redirecting to dashboard...', 'info');
                        console.log('🚀 Redirecting to admin dashboard...');
                        window.location.href = '../admin_dashboard/admin.html';
                    }, 1500);
                } else {
                    console.log('👤 User role is:', role, '- staying on passenger interface');
                }
            });
            
        } catch (error) {
            console.error('Login error:', error);
            showNotification(this.getErrorMessage(error), 'error');
        }
    }

    // Hash function for duplicate detection
    async hashString(str) {
        const encoder = new TextEncoder();
        const data = encoder.encode(str.toLowerCase().trim());
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    // Check for duplicate passengers
    async checkDuplicatePassenger(email, phone) {
        const emailHash = await this.hashString(email);
        const phoneHash = phone ? await this.hashString(phone) : null;
        
        // Check email hash
        const emailCheck = await this.db.collection('passengers')
            .where('emailHash', '==', emailHash)
            .limit(1)
            .get();
            
        if (!emailCheck.empty) {
            return { isDuplicate: true, field: 'email' };
        }
        
        // Check phone hash if provided
        if (phoneHash) {
            const phoneCheck = await this.db.collection('passengers')
                .where('phoneHash', '==', phoneHash)
                .limit(1)
                .get();
                
            if (!phoneCheck.empty) {
                return { isDuplicate: true, field: 'phone' };
            }
        }
        
        return { isDuplicate: false };
    }

    async handleSignup() {
        const name = document.getElementById('signupName').value;
        const email = document.getElementById('signupEmail').value;
        const password = document.getElementById('signupPassword').value;
        const phone = document.getElementById('signupPhone')?.value || '';
        const requestedRole = document.getElementById('userRole').value;

        // Basic validation
        if (!name || !email || !password) {
            showNotification('Please fill in all required fields', 'error');
            return;
        }

        if (password.length < 6) {
            showNotification('Password must be at least 6 characters long', 'error');
            return;
        }

        // Block admin signup - admins must use pre-configured credentials
        if (requestedRole === 'admin') {
            showNotification('Admin accounts cannot be created through signup. Please use admin login with pre-configured credentials.', 'error');
            return;
        }
        
        // All signups create passenger accounts
        const actualRole = 'passenger';

        try {
            showNotification('Checking for duplicate accounts...', 'info');
            
            // Check for duplicates using hashing algorithm
            const duplicateCheck = await this.checkDuplicatePassenger(email, phone);
            if (duplicateCheck.isDuplicate) {
                showNotification(`Account with this ${duplicateCheck.field} already exists!`, 'error');
                return;
            }
            
            showNotification('Creating account...', 'info');
            const userCredential = await this.auth.createUserWithEmailAndPassword(email, password);
            
            console.log('Account created successfully:', userCredential.user.email);
            
            // Update user profile
            await userCredential.user.updateProfile({
                displayName: name
            });

            // Generate hashes for duplicate detection
            const emailHash = await this.hashString(email);
            const phoneHash = phone ? await this.hashString(phone) : null;
            
            // Generate unique referral code
            const referralCode = `MRT${Date.now().toString(36).toUpperCase()}`;

            // Save additional user data to Firestore with secure role
            await this.db.collection('users').doc(userCredential.user.uid).set({
                name: name,
                email: email,
                role: actualRole, // Use the securely determined role
                createdAt: new Date(),
                bookings: [],
                isAdmin: actualRole === 'admin' // Additional security flag
            });
            
            // Save enhanced passenger data for business analytics
            await this.db.collection('passengers').doc(userCredential.user.uid).set({
                uid: userCredential.user.uid,
                name: name,
                email: email,
                phone: phone || null,
                emailHash: emailHash,
                phoneHash: phoneHash,
                registrationDate: firebase.firestore.FieldValue.serverTimestamp(),
                // Customer Lifecycle Stage
                lifecycleStage: 'registered', // prospect → registered → customer → loyal
                loyaltyTier: 'bronze', // bronze → silver → gold → platinum
                // RFM Metrics (will be calculated by Cloud Functions)
                rfmScore: {
                    recency: 0,
                    frequency: 0,
                    monetary: 0,
                    segment: 'New' // VIP, Regular, At-Risk, Lost, New
                },
                // Customer Lifetime Value
                clv: 0,
                totalSpent: 0,
                totalBookings: 0,
                // Referral System
                referralCode: referralCode,
                referredBy: null,
                // Timestamps
                lastActivityDate: firebase.firestore.FieldValue.serverTimestamp(),
                lastBookingDate: null
            });

            console.log('User data saved to Firestore');
            
            // Close the modal immediately
            const signupModal = document.getElementById('signupModal');
            if (signupModal) {
                signupModal.style.display = 'none';
                signupModal.classList.remove('show');
                console.log('Signup modal closed');
            }
            
            // Show success message
            showNotification(`Account created successfully! Welcome, ${name}!`, 'success');
            
            // Force UI update immediately
            this.updateUI(userCredential.user);
            
            // Clear the form
            document.getElementById('signupForm').reset();
            
            // Check if admin and redirect (using actualRole, not requested role)
            if (actualRole === 'admin') {
                setTimeout(() => {
                    showNotification('Welcome, Admin! Redirecting to admin dashboard...', 'info');
                    window.location.href = '../admin_dashboard/admin.html';
                }, 2000);
            } else {
                setTimeout(() => {
                    showNotification('Welcome to Mumbai Railway Tracker!', 'success');
                }, 500);
            }
            
        } catch (error) {
            console.error('Signup error:', error);
            showNotification(this.getErrorMessage(error), 'error');
        }
    }

    async logout() {
        try {
            await this.auth.signOut();
            
            // Clear authentication data
            localStorage.removeItem('isAuthenticated');
            localStorage.removeItem('userRole');
            localStorage.removeItem('userName');
            localStorage.removeItem('userEmail');
            
            console.log('🚪 User logged out - redirecting to centralized login');
            showNotification('Logged out successfully! Redirecting...', 'success');
            
            // Redirect to centralized login page after a short delay
            setTimeout(() => {
                window.location.href = '../../login.html';
            }, 1500);
        } catch (error) {
            console.error('Logout error:', error);
            showNotification('Error logging out', 'error');
        }
    }

    updateUI(user) {
        console.log('Updating UI for user:', user ? user.email : 'No user');
        
        // Check centralized authentication
        const isAuthenticated = localStorage.getItem('isAuthenticated');
        
        if (!user && isAuthenticated !== 'true') {
            // User is not authenticated - redirect to centralized login
            console.log('❌ No authentication - redirecting to login');
            window.location.href = '../../login.html';
            return;
        }
        
        const landingPage = document.getElementById('landingPage');
        const mainApp = document.getElementById('mainApp');
        const userProfile = document.getElementById('userProfile');
        const userName = document.getElementById('userName');
        const userRole = document.getElementById('userRole');

        if (user || isAuthenticated === 'true') {
            // User is authenticated - show main app, hide landing
            if (landingPage) landingPage.style.display = 'none';
            if (mainApp) mainApp.style.display = 'block';
            if (userProfile) userProfile.style.display = 'flex';
            
            if (userName && user) {
                userName.textContent = user.displayName || user.email;
            }
            
            if (userRole) {
                userRole.textContent = '🚊 Passenger';
                userRole.className = 'user-role passenger';
            }
        }
    }

    isAdminEmail(email) {
        return this.adminEmails.includes(email.toLowerCase());
    }

    getAdminAccount(email) {
        return this.adminAccounts.find(account => account.email.toLowerCase() === email.toLowerCase());
    }

    isValidAdminCredentials(email, password) {
        const adminAccount = this.getAdminAccount(email);
        return adminAccount && adminAccount.password === password;
    }

    async getUserRole(userId) {
        try {
            console.log('🔍 Getting user role for userId:', userId);
            const userDoc = await this.db.collection('users').doc(userId).get();
            if (userDoc.exists) {
                const userData = userDoc.data();
                console.log('📋 User data from DB:', userData);
                console.log('📧 Email from DB:', userData.email);
                console.log('🎭 Role from DB:', userData.role);
                console.log('✅ Is admin email?', this.isAdminEmail(userData.email));
                
                // Security check: Only allow admin role for whitelisted emails
                if (userData.role === 'admin' && this.isAdminEmail(userData.email)) {
                    console.log('🔐 Admin access confirmed!');
                    return 'admin';
                } else {
                    console.log('👤 Not admin - returning passenger role');
                }
            } else {
                console.log('❌ User document does not exist');
            }
            return 'passenger';
        } catch (error) {
            console.error('Error getting user role:', error);
            return 'passenger';
        }
    }

    async handleAdminLogin(email, password) {
        try {
            const adminAccount = this.getAdminAccount(email);
            let userCredential;
            
            console.log('🔐 Attempting admin login for:', email);
            
            try {
                // Try to sign in with existing account
                userCredential = await this.auth.signInWithEmailAndPassword(email, password);
                console.log('✅ Admin signed in with existing account:', email);
            } catch (signInError) {
                console.log('⚠️ Sign in failed, error code:', signInError.code);
                
                if (signInError.code === 'auth/user-not-found' || 
                    signInError.code === 'auth/wrong-password' || 
                    signInError.code === 'auth/invalid-credential' ||
                    signInError.code === 'auth/invalid-email') {
                    
                    // Create admin account if it doesn't exist
                    console.log('🆕 Creating new admin account:', email);
                    userCredential = await this.auth.createUserWithEmailAndPassword(email, password);
                    
                    // Update profile
                    await userCredential.user.updateProfile({
                        displayName: adminAccount.name
                    });
                    
                    // Save admin data to Firestore
                    await this.db.collection('users').doc(userCredential.user.uid).set({
                        name: adminAccount.name,
                        email: email,
                        role: 'admin',
                        createdAt: new Date(),
                        isAdmin: true,
                        adminLevel: 'super'
                    });
                    
                    showNotification(`Admin account created for ${adminAccount.name}!`, 'success');
                } else {
                    throw signInError;
                }
            }
            
            // Close login modal
            const loginModal = document.getElementById('loginModal');
            if (loginModal) {
                loginModal.style.display = 'none';
                loginModal.classList.remove('show');
            }
            
            // Clear form
            document.getElementById('loginForm').reset();
            
            // Update UI
            this.updateUI(userCredential.user);
            
            // Redirect to admin dashboard
            setTimeout(() => {
                showNotification(`Welcome, ${adminAccount.name}! Redirecting to admin dashboard...`, 'info');
                console.log('🚀 Redirecting admin to dashboard...');
                window.location.href = '../admin_dashboard/admin.html';
            }, 1500);
            
        } catch (error) {
            console.error('Admin login error:', error);
            showNotification('Admin login failed. Please contact system administrator.', 'error');
        }
    }

    redirectToAdminDashboard() {
        showNotification('Redirecting to Admin Dashboard...', 'info');
        // Redirect to admin dashboard
        setTimeout(() => {
            window.location.href = '../admin_dashboard/admin.html';
        }, 1500);
    }

    initializePassengerFeatures() {
        console.log('🚊 Initializing passenger features...');
        
        // Initialize the default tracker tab
        setTimeout(() => {
            if (typeof initializeTracker === 'function' && !window.mapInitialized) {
                console.log('🗺️ Auto-initializing tracker map...');
                initializeTracker();
            }
        }, 1000);
    }

    getErrorMessage(error) {
        switch (error.code) {
            case 'auth/user-not-found':
                return 'No account found with this email address.';
            case 'auth/wrong-password':
                return 'Incorrect password. Please try again.';
            case 'auth/email-already-in-use':
                return 'An account with this email already exists.';
            case 'auth/weak-password':
                return 'Password should be at least 6 characters long.';
            case 'auth/invalid-email':
                return 'Please enter a valid email address.';
            case 'auth/too-many-requests':
                return 'Too many failed attempts. Please try again later.';
            default:
                return error.message || 'An error occurred. Please try again.';
        }
    }

    // Check if user is logged in
    isLoggedIn() {
        return this.currentUser !== null;
    }

    // Get current user
    getCurrentUser() {
        return this.currentUser;
    }

    // Require authentication for booking
    requireAuth(callback) {
        if (this.isLoggedIn()) {
            callback();
        } else {
            showNotification('Please login to book tickets', 'error');
            this.showLoginModal();
        }
    }
    
    /**
     * Setup activity tracking for all user interactions
     */
    setupActivityTracking() {
        console.log('🎯 Setting up activity tracking...');
        
        // Track all button clicks
        document.addEventListener('click', (e) => {
            const target = e.target;
            
            // Track button clicks
            if (target.tagName === 'BUTTON' && target.id) {
                if (window.activityTracker) {
                    window.activityTracker.trackClick(target.id, target.textContent);
                }
            }
        });
        
        // Track search inputs (with debounce)
        let searchTimeout;
        const searchInputs = document.querySelectorAll('input[type="text"], input[type="search"]');
        searchInputs.forEach(input => {
            input.addEventListener('input', (e) => {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => {
                    if (e.target.value && window.activityTracker) {
                        window.activityTracker.trackSearch(e.target.value);
                    }
                }, 1000); // Wait 1 second after user stops typing
            });
        });
        
        console.log('✅ Activity tracking setup complete');
    }
}

// Global auth manager instance
let authManager = null;

// Create test account for development
async function createTestAccount() {
    try {
        const auth = firebase.auth();
        const db = firebase.firestore();
        const testEmail = 'siva@gmail.com';
        const testPassword = '123456';
        
        // Check if user already exists
        try {
            await auth.signInWithEmailAndPassword(testEmail, testPassword);
            console.log('Test account already exists and is signed in');
            return;
        } catch (error) {
            // User doesn't exist, create them
            if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password') {
                const userCredential = await auth.createUserWithEmailAndPassword(testEmail, testPassword);
                
                // Add user to Firestore with passenger role
                await db.collection('users').doc(userCredential.user.uid).set({
                    name: 'Siva',
                    email: testEmail,
                    role: 'passenger',
                    createdAt: new Date().toISOString()
                });
                
                console.log('Test account created successfully');
                showNotification('Test account created! You can now login with siva@gmail.com / 123456', 'success');
            }
        }
    } catch (error) {
        console.error('Error creating test account:', error);
    }
}

// Initialize auth when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    authManager = new AuthManager();
    
    // Create test account after a short delay
    setTimeout(() => {
        createTestAccount();
    }, 2000);
});

// Export for use in other files
window.authManager = authManager;