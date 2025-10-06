#!/bin/bash

# Mumbai Transport Tracker - Deployment Script
# Author: Auto-generated
# Date: October 4, 2025

echo "═══════════════════════════════════════════════════"
echo "🚌 Mumbai Transport Tracker - Deployment Script 🚌"
echo "═══════════════════════════════════════════════════"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if we're in the right directory
if [ ! -f "login.html" ]; then
    echo -e "${RED}❌ Error: login.html not found!${NC}"
    echo "Please run this script from the project root directory."
    exit 1
fi

echo -e "${BLUE}Select deployment platform:${NC}"
echo ""
echo "  1) 🔥 Firebase Hosting (Free, Global CDN, SSL)"
echo "  2) ⚡ Vercel (Fastest, Zero Config, Free)"
echo "  3) 🎯 Netlify (Easy Deploy, Free Tier)"
echo "  4) 🐙 GitHub Pages (Free Forever)"
echo "  5) 💻 Local Development Server"
echo "  6) 📋 Show Deployment Status"
echo "  7) 🛠️  Fix File Structure (Move login.html)"
echo ""
read -p "Enter your choice (1-7): " choice

case $choice in
    1)
        echo ""
        echo -e "${BLUE}🔥 Deploying to Firebase Hosting...${NC}"
        echo ""
        
        # Check if Firebase CLI is installed
        if ! command -v firebase &> /dev/null; then
            echo -e "${YELLOW}⚠️  Firebase CLI not found. Installing...${NC}"
            npm install -g firebase-tools
        fi
        
        # Check if logged in
        echo "Checking Firebase login status..."
        if ! firebase projects:list &> /dev/null; then
            echo -e "${YELLOW}🔐 Please login to Firebase:${NC}"
            firebase login
        fi
        
        # Deploy
        echo ""
        echo -e "${GREEN}Deploying to Firebase...${NC}"
        firebase deploy --only hosting
        
        if [ $? -eq 0 ]; then
            echo ""
            echo -e "${GREEN}✅ Successfully deployed to Firebase!${NC}"
            echo ""
            echo "Your app is now live at:"
            echo "🌐 https://your-project-id.web.app"
            echo "🌐 https://your-project-id.firebaseapp.com"
        else
            echo -e "${RED}❌ Deployment failed. Check errors above.${NC}"
        fi
        ;;
        
    2)
        echo ""
        echo -e "${BLUE}⚡ Deploying to Vercel...${NC}"
        echo ""
        
        # Check if Vercel CLI is installed
        if ! command -v vercel &> /dev/null; then
            echo -e "${YELLOW}⚠️  Vercel CLI not found. Installing...${NC}"
            npm install -g vercel
        fi
        
        # Deploy
        echo ""
        echo -e "${GREEN}Deploying to Vercel...${NC}"
        vercel --prod
        
        if [ $? -eq 0 ]; then
            echo ""
            echo -e "${GREEN}✅ Successfully deployed to Vercel!${NC}"
            echo ""
            echo "Your app is now live!"
            echo "Check the URL printed above ☝️"
        else
            echo -e "${RED}❌ Deployment failed. Check errors above.${NC}"
        fi
        ;;
        
    3)
        echo ""
        echo -e "${BLUE}🎯 Deploying to Netlify...${NC}"
        echo ""
        
        # Check if Netlify CLI is installed
        if ! command -v netlify &> /dev/null; then
            echo -e "${YELLOW}⚠️  Netlify CLI not found. Installing...${NC}"
            npm install -g netlify-cli
        fi
        
        # Check if logged in
        echo "Checking Netlify login status..."
        if ! netlify status &> /dev/null; then
            echo -e "${YELLOW}🔐 Please login to Netlify:${NC}"
            netlify login
        fi
        
        # Deploy
        echo ""
        echo -e "${GREEN}Deploying to Netlify...${NC}"
        netlify deploy --prod
        
        if [ $? -eq 0 ]; then
            echo ""
            echo -e "${GREEN}✅ Successfully deployed to Netlify!${NC}"
            echo ""
            echo "Your app is now live!"
            echo "Check the URL printed above ☝️"
        else
            echo -e "${RED}❌ Deployment failed. Check errors above.${NC}"
        fi
        ;;
        
    4)
        echo ""
        echo -e "${BLUE}🐙 GitHub Pages Deployment Guide${NC}"
        echo ""
        echo "To deploy to GitHub Pages:"
        echo ""
        echo "1. Create a GitHub repository (if not already done):"
        echo "   ${YELLOW}git init${NC}"
        echo "   ${YELLOW}git add .${NC}"
        echo "   ${YELLOW}git commit -m 'Initial commit'${NC}"
        echo "   ${YELLOW}git remote add origin https://github.com/YOUR_USERNAME/mumbai-transport-tracker.git${NC}"
        echo "   ${YELLOW}git push -u origin main${NC}"
        echo ""
        echo "2. Enable GitHub Pages in repository settings:"
        echo "   - Go to Settings → Pages"
        echo "   - Source: Deploy from branch"
        echo "   - Branch: main"
        echo "   - Folder: / (root)"
        echo "   - Click Save"
        echo ""
        echo "3. Your site will be available at:"
        echo "   🌐 https://YOUR_USERNAME.github.io/mumbai-transport-tracker/"
        echo ""
        read -p "Press Enter to continue..."
        ;;
        
    5)
        echo ""
        echo -e "${BLUE}💻 Starting Local Development Server...${NC}"
        echo ""
        
        # Check if port 8080 is available
        if lsof -Pi :8080 -sTCP:LISTEN -t >/dev/null ; then
            echo -e "${YELLOW}⚠️  Port 8080 is already in use.${NC}"
            echo "Killing existing process..."
            pkill -f "python3 -m http.server 8080"
            sleep 2
        fi
        
        echo -e "${GREEN}Starting server on port 8080...${NC}"
        echo ""
        echo "═══════════════════════════════════════════════════"
        echo "🌐 Server is running!"
        echo "═══════════════════════════════════════════════════"
        echo ""
        echo "📱 Access your app at:"
        echo "   ${GREEN}http://localhost:8080/login.html${NC}"
        echo ""
        echo "📋 Quick Links:"
        echo "   Admin Dashboard:  http://localhost:8080/frontend/admin_dashboard/admin.html"
        echo "   Passenger App:    http://localhost:8080/frontend/passenger_app/index.html"
        echo ""
        echo "Press Ctrl+C to stop the server"
        echo "═══════════════════════════════════════════════════"
        echo ""
        
        cd /Users/sksa.v.n/Documents/public-transport-tracker-system
        python3 -m http.server 8080
        ;;
        
    6)
        echo ""
        echo -e "${BLUE}📋 Deployment Status Check${NC}"
        echo ""
        
        # Check Firebase
        echo "🔥 Firebase Hosting:"
        if command -v firebase &> /dev/null; then
            echo "   ✅ Firebase CLI installed"
            if firebase projects:list &> /dev/null 2>&1; then
                echo "   ✅ Logged in to Firebase"
            else
                echo "   ❌ Not logged in to Firebase"
            fi
        else
            echo "   ❌ Firebase CLI not installed"
        fi
        
        # Check Vercel
        echo ""
        echo "⚡ Vercel:"
        if command -v vercel &> /dev/null; then
            echo "   ✅ Vercel CLI installed"
        else
            echo "   ❌ Vercel CLI not installed"
        fi
        
        # Check Netlify
        echo ""
        echo "🎯 Netlify:"
        if command -v netlify &> /dev/null; then
            echo "   ✅ Netlify CLI installed"
            if netlify status &> /dev/null 2>&1; then
                echo "   ✅ Logged in to Netlify"
            else
                echo "   ❌ Not logged in to Netlify"
            fi
        else
            echo "   ❌ Netlify CLI not installed"
        fi
        
        # Check Git
        echo ""
        echo "🐙 Git/GitHub:"
        if command -v git &> /dev/null; then
            echo "   ✅ Git installed"
            if [ -d .git ]; then
                echo "   ✅ Git repository initialized"
                if git remote -v | grep origin &> /dev/null; then
                    echo "   ✅ Remote repository configured"
                else
                    echo "   ❌ No remote repository configured"
                fi
            else
                echo "   ❌ Not a git repository"
            fi
        else
            echo "   ❌ Git not installed"
        fi
        
        # Check file structure
        echo ""
        echo "📁 File Structure:"
        if [ -f "login.html" ]; then
            echo "   ✅ login.html (root)"
        else
            echo "   ❌ login.html not found in root"
        fi
        
        if [ -f "frontend/admin_dashboard/admin.html" ]; then
            echo "   ✅ admin.html"
        else
            echo "   ❌ admin.html not found"
        fi
        
        if [ -f "frontend/passenger_app/index.html" ]; then
            echo "   ✅ passenger app"
        else
            echo "   ❌ passenger app not found"
        fi
        
        if [ -f "vercel.json" ]; then
            echo "   ✅ vercel.json configured"
        else
            echo "   ⚠️  vercel.json not found"
        fi
        
        if [ -f "netlify.toml" ]; then
            echo "   ✅ netlify.toml configured"
        else
            echo "   ⚠️  netlify.toml not found"
        fi
        
        echo ""
        read -p "Press Enter to continue..."
        ;;
        
    7)
        echo ""
        echo -e "${BLUE}🛠️  File Structure Fix${NC}"
        echo ""
        echo "This will move login.html to the frontend directory"
        echo "and update all redirect paths."
        echo ""
        read -p "Continue? (y/n): " confirm
        
        if [ "$confirm" = "y" ] || [ "$confirm" = "Y" ]; then
            echo ""
            echo "Moving login.html to frontend directory..."
            mv login.html frontend/login.html
            
            echo "✅ login.html moved to frontend/"
            echo ""
            echo -e "${YELLOW}⚠️  Important: Update redirect paths in:${NC}"
            echo "   - frontend/admin_dashboard/admin.html"
            echo "   - frontend/passenger_app/js/auth.js"
            echo ""
            echo "   Change: ../../login.html → ../login.html"
            echo ""
            echo "Would you like me to update these automatically? (y/n): "
            read -p "" auto_update
            
            if [ "$auto_update" = "y" ] || [ "$auto_update" = "Y" ]; then
                echo "Updating paths..."
                
                # Update admin.html
                sed -i '' 's|../../login.html|../login.html|g' frontend/admin_dashboard/admin.html
                echo "✅ Updated admin.html"
                
                # Update auth.js
                sed -i '' 's|../../login.html|../login.html|g' frontend/passenger_app/js/auth.js
                echo "✅ Updated auth.js"
                
                echo ""
                echo -e "${GREEN}✅ All paths updated successfully!${NC}"
            else
                echo "Skipping automatic updates. Please update manually."
            fi
        else
            echo "Operation cancelled."
        fi
        
        echo ""
        read -p "Press Enter to continue..."
        ;;
        
    *)
        echo ""
        echo -e "${RED}❌ Invalid choice. Please run the script again.${NC}"
        exit 1
        ;;
esac

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo -e "${GREEN}✅ Deployment script completed!${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════${NC}"
echo ""
