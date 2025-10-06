// Admin Authentication & Security
class AdminAuth {
    constructor() {
        this.auth = firebase.auth();
        this.db = firebase.firestore();
        this.currentUser = null;
        // Pre-configured admin accounts (must match main auth)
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
        this.initializeAdminAuth();
    }

    initializeAdminAuth() {
        // Configure emulator for development
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            this.auth.useEmulator('http://127.0.0.1:9199');
            this.db.useEmulator('127.0.0.1', 8188);
        }

        // Add timeout to prevent infinite loading
        setTimeout(() => {
            if (document.getElementById('loadingScreen') && document.getElementById('loadingScreen').style.display !== 'none') {
                console.log('⏰ Authentication timeout - redirecting to login');
                this.redirectToLogin();
            }
        }, 1000); // 1 second timeout

        // Set up auth state listener
        this.auth.onAuthStateChanged(async (user) => {
            console.log('🔍 Admin Auth State Changed:', user ? user.email : 'No user');
            
            if (user) {
                console.log('✅ User detected:', user.email);
                try {
                    // Check if user is authorized admin
                    const isAuthorized = await this.verifyAdminAccess(user);
                    if (isAuthorized) {
                        console.log('🔐 Admin access authorized');
                        this.currentUser = user;
                        this.initializeAdminDashboard(user);
                    } else {
                        console.log('❌ Admin access denied');
                        this.denyAccess('You are not authorized to access the admin dashboard.');
                    }
                } catch (error) {
                    console.error('❌ Error verifying admin access:', error);
                    this.denyAccess('Error verifying admin credentials. Please try again.');
                }
            } else {
                console.log('❌ No user logged in - showing login form');
                this.showAdminLoginForm();
            }
        });

        // Logout functionality will be set up after dashboard initialization

        // Check current user immediately - if no user, show login form instead of redirecting
        const currentUser = this.auth.currentUser;
        if (currentUser) {
            console.log('🔍 Current user detected immediately:', currentUser.email);
            this.verifyAdminAccess(currentUser).then(isAuthorized => {
                if (isAuthorized) {
                    this.initializeAdminDashboard(currentUser);
                } else {
                    this.denyAccess('You are not authorized to access the admin dashboard.');
                }
            });
        } else {
            console.log('🔍 No current user - showing admin login form');
            // Show admin login form instead of redirecting
            this.showAdminLoginForm();
        }
    }

    isAdminEmail(email) {
        return this.adminEmails.includes(email.toLowerCase());
    }

    async verifyAdminAccess(user) {
        try {
            // Check if email is in whitelist
            if (!this.isAdminEmail(user.email)) {
                console.log('Email not in admin whitelist:', user.email);
                return false;
            }

            // Check user role in database
            const userDoc = await this.db.collection('users').doc(user.uid).get();
            if (userDoc.exists) {
                const userData = userDoc.data();
                if (userData.role === 'admin' && userData.isAdmin === true) {
                    console.log('Admin access granted for:', user.email);
                    return true;
                }
            }

            console.log('User role verification failed for:', user.email);
            return false;
        } catch (error) {
            console.error('Error verifying admin access:', error);
            return false;
        }
    }

    initializeAdminDashboard(user) {
        console.log('🚀 Initializing admin dashboard for:', user.email);
        
        // Update admin info in UI
        const adminName = document.getElementById('adminName');
        if (adminName) {
            adminName.textContent = user.displayName || user.email;
            console.log('✅ Updated admin name in UI');
        } else {
            console.log('⚠️ Admin name element not found');
        }

        // Hide loading screen first
        const loadingScreen = document.getElementById('loadingScreen');
        if (loadingScreen) {
            loadingScreen.style.display = 'none';
            console.log('✅ Hidden loading screen');
        } else {
            console.log('⚠️ Loading screen element not found');
        }

        // Show admin panel
        const adminContainer = document.querySelector('.admin-container');
        if (adminContainer) {
            adminContainer.style.display = 'flex';
            console.log('✅ Showed admin container');
        } else {
            console.log('❌ Admin container not found!');
        }

        console.log('✅ Admin dashboard initialized successfully for:', user.email);
        
        // Setup logout functionality after dashboard is displayed
        this.setupLogoutButton();
        
        // Initialize dashboard functionality if available
        if (typeof initializeAdminDashboard === 'function') {
            initializeAdminDashboard();
        }
    }

    denyAccess(message) {
        // Hide admin panel
        const adminContainer = document.querySelector('.admin-container');
        if (adminContainer) {
            adminContainer.style.display = 'none';
        }

        // Show access denied message
        document.body.innerHTML = `
            <div style="display: flex; justify-content: center; align-items: center; height: 100vh; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;">
                <div style="text-align: center; color: white; max-width: 500px; padding: 40px; border-radius: 20px; background: rgba(255,255,255,0.1); backdrop-filter: blur(10px);">
                    <h1 style="font-size: 3rem; margin-bottom: 20px;">🚫</h1>
                    <h2 style="margin-bottom: 20px;">Access Denied</h2>
                    <p style="margin-bottom: 30px; font-size: 1.1rem; opacity: 0.9;">${message}</p>
                    <p style="margin-bottom: 30px; font-size: 0.9rem; opacity: 0.7;">Only authorized Mumbai Railway administrators can access this dashboard.</p>
                    <button onclick="window.location.href='../passenger_app/index.html'" 
                            style="padding: 15px 30px; background: rgba(255,255,255,0.2); color: white; border: 2px solid white; border-radius: 25px; font-size: 1rem; cursor: pointer; transition: all 0.3s ease;">
                        Return to Main Site
                    </button>
                </div>
            </div>
        `;
    }

    showAdminLoginForm() {
        // Hide loading screen
        const loadingScreen = document.getElementById('loadingScreen');
        if (loadingScreen) {
            loadingScreen.style.display = 'none';
        }

        // Show admin login form
        document.body.innerHTML = `
            <div style="display: flex; justify-content: center; align-items: center; height: 100vh; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;">
                <div style="text-align: center; color: white; max-width: 400px; padding: 40px; border-radius: 20px; background: rgba(255,255,255,0.1); backdrop-filter: blur(10px);">
                    <h1 style="font-size: 3rem; margin-bottom: 20px;">🚌</h1>
                    <h2 style="margin-bottom: 20px;">Admin Login</h2>
                    <p style="margin-bottom: 30px; font-size: 1.1rem; opacity: 0.9;">Enter your admin credentials to access the dashboard</p>
                    
                    <form id="adminLoginForm" style="text-align: left;">
                        <div style="margin-bottom: 20px;">
                            <input type="email" id="adminEmail" placeholder="Admin Email" required 
                                   style="width: 100%; padding: 15px; border: none; border-radius: 10px; background: rgba(255,255,255,0.2); color: white; font-size: 1rem;" />
                        </div>
                        <div style="margin-bottom: 30px;">
                            <input type="password" id="adminPassword" placeholder="Password" required 
                                   style="width: 100%; padding: 15px; border: none; border-radius: 10px; background: rgba(255,255,255,0.2); color: white; font-size: 1rem;" />
                        </div>
                        <button type="submit" style="width: 100%; padding: 15px; background: linear-gradient(45deg, #667eea, #764ba2); color: white; border: none; border-radius: 10px; font-size: 1rem; cursor: pointer; margin-bottom: 20px;">
                            Login as Admin
                        </button>
                    </form>
                    
                    <div id="loginError" style="color: #ff6b6b; margin-top: 15px; display: none;"></div>
                    
                    <p style="margin-top: 30px; font-size: 0.9rem; opacity: 0.7;">
                        <a href="../passenger_app/index.html" style="color: white; text-decoration: underline;">← Back to Main Site</a>
                    </p>
                </div>
            </div>
        `;

        // Add form submit handler
        document.getElementById('adminLoginForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('adminEmail').value;
            const password = document.getElementById('adminPassword').value;
            const errorDiv = document.getElementById('loginError');

            try {
                // Show loading
                const submitBtn = e.target.querySelector('button[type="submit"]');
                submitBtn.textContent = 'Logging in...';
                submitBtn.disabled = true;

                // Sign in with Firebase Auth
                await this.auth.signInWithEmailAndPassword(email, password);
                console.log('Admin login successful');
                
            } catch (error) {
                console.error('Admin login error:', error);
                errorDiv.style.display = 'block';
                errorDiv.textContent = 'Invalid admin credentials. Please try again.';
                
                // Reset button
                const submitBtn = e.target.querySelector('button[type="submit"]');
                submitBtn.textContent = 'Login as Admin';
                submitBtn.disabled = false;
            }
        });
    }

    setupLogoutButton() {
        console.log('🔧 Setting up logout button...');
        
        // Multiple attempts to find and setup logout button
        let attempts = 0;
        const maxAttempts = 5;
        
        const setupLogout = () => {
            attempts++;
            const logoutBtn = document.getElementById('logoutBtn');
            
            if (logoutBtn) {
                console.log('✅ Logout button found on attempt', attempts);
                
                // Clear any existing handlers
                logoutBtn.onclick = null;
                logoutBtn.removeEventListener('click', this.logoutHandler);
                
                // Create bound handler
                this.logoutHandler = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    console.log('🔐 Logout button clicked!');
                    this.logout();
                };
                
                // Multiple ways to attach the handler
                logoutBtn.onclick = this.logoutHandler;
                logoutBtn.addEventListener('click', this.logoutHandler);
                
                // Also add attribute-based handler as backup
                logoutBtn.setAttribute('onclick', 'window.adminAuth.logout()');
                
                console.log('✅ Logout button handlers attached (onclick, addEventListener, attribute)');
                return true;
            } else {
                console.log(`❌ Logout button not found (attempt ${attempts}/${maxAttempts})`);
                
                if (attempts < maxAttempts) {
                    setTimeout(setupLogout, 1000); // Try again in 1 second
                }
                return false;
            }
        };
        
        // Initial attempt
        setupLogout();
    }

    redirectToLogin() {
        console.log('🔄 Redirecting to login page');
        // Redirect immediately to login page (relative path)
        window.location.href = '../passenger_app/index.html';
    }

    async logout() {
        try {
            // Show confirmation dialog
            const confirmed = confirm('Are you sure you want to logout from the admin dashboard?');
            if (!confirmed) {
                return; // User cancelled logout
            }

            console.log('🔐 Admin logging out...');
            
            // Sign out from Firebase
            await this.auth.signOut();
            
            console.log('✅ Admin logged out successfully');
            
            // Show admin login form instead of redirecting to passenger app
            this.showAdminLoginForm();
            
        } catch (error) {
            console.error('❌ Logout error:', error);
            alert('Error logging out. Please try again.');
        }
    }
}

// Initialize admin authentication immediately and make it globally available
window.adminAuth = new AdminAuth();