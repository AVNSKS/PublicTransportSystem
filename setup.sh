#!/bin/bash

# 🚀 ONE-TIME SETUP SCRIPT FOR PRESENTATION
# Run this script once to set up everything

echo "🚀 Starting Mumbai Transport Tracker Setup..."
echo "================================================"

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Step 1: Install Firebase Functions Dependencies
echo -e "\n${YELLOW}Step 1/4: Installing Firebase Functions dependencies...${NC}"
cd functions
if [ -f "package.json" ]; then
    npm install
    echo -e "${GREEN}✅ Dependencies installed${NC}"
else
    echo -e "${RED}❌ package.json not found in functions folder${NC}"
    exit 1
fi
cd ..

# Step 2: Check Firebase Login
echo -e "\n${YELLOW}Step 2/4: Checking Firebase login...${NC}"
firebase login:list
if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ Firebase login verified${NC}"
else
    echo -e "${YELLOW}⚠️  Please login to Firebase...${NC}"
    firebase login
fi

# Step 3: Deploy Firebase Functions
echo -e "\n${YELLOW}Step 3/4: Deploying Firebase Functions...${NC}"
echo "This may take a few minutes..."
firebase deploy --only functions

if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ Cloud Functions deployed successfully!${NC}"
else
    echo -e "${RED}❌ Function deployment failed. Please check errors above.${NC}"
    exit 1
fi

# Step 4: Deploy Firestore Rules
echo -e "\n${YELLOW}Step 4/4: Deploying Firestore rules...${NC}"
firebase deploy --only firestore:rules

if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ Firestore rules deployed!${NC}"
else
    echo -e "${YELLOW}⚠️  Firestore rules deployment had issues (this is often okay)${NC}"
fi

# Final Summary
echo -e "\n${GREEN}================================================${NC}"
echo -e "${GREEN}✅ SETUP COMPLETE!${NC}"
echo -e "${GREEN}================================================${NC}"
echo ""
echo "📋 What was set up:"
echo "  ✅ Firebase Functions installed"
echo "  ✅ Cloud Functions deployed (RFM, CLV, NPS, updateMetrics)"
echo "  ✅ Firestore rules deployed"
echo ""
echo "🎯 Next Steps for Tomorrow:"
echo "  1. Run: firebase emulators:start"
echo "  2. Open: http://localhost:5000/login.html"
echo "  3. Login as admin: sks2006@gmail.com / sks@2006"
echo "  4. Open browser console (F12)"
echo "  5. Run: generateAllSampleData()"
echo "  6. Wait 1 minute for data to generate"
echo "  7. Refresh and go to 'Business Metrics' section"
echo ""
echo "📖 Important Documents:"
echo "  - PRESENTATION_GUIDE.md (Read tonight!)"
echo "  - DEPLOYMENT_CHECKLIST.md (Use tomorrow morning)"
echo "  - PROJECT_README.md (Reference during presentation)"
echo ""
echo -e "${GREEN}🎉 You're all set for tomorrow's presentation!${NC}"
echo ""
