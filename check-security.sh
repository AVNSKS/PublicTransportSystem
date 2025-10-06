#!/bin/bash

echo "🔍 Git Security Check - Before Pushing to GitHub"
echo "=================================================="
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

ERRORS=0
WARNINGS=0

echo "1️⃣ Checking .gitignore file..."
if [ -f .gitignore ]; then
    echo -e "${GREEN}✅ .gitignore exists${NC}"
else
    echo -e "${RED}❌ .gitignore NOT FOUND${NC}"
    ERRORS=$((ERRORS + 1))
fi
echo ""

echo "2️⃣ Checking for sensitive files that should be ignored..."

# Check for service account keys
echo "   Checking for service account keys..."
SERVICE_KEYS=$(find . -name "*serviceAccountKey*.json" -o -name "*firebase-adminsdk*.json" 2>/dev/null | wc -l)
if [ $SERVICE_KEYS -eq 0 ]; then
    echo -e "   ${GREEN}✅ No service account keys found${NC}"
else
    echo -e "   ${RED}❌ WARNING: Found $SERVICE_KEYS service account key(s)!${NC}"
    find . -name "*serviceAccountKey*.json" -o -name "*firebase-adminsdk*.json"
    ERRORS=$((ERRORS + 1))
fi

# Check for .env files
echo "   Checking for .env files..."
ENV_FILES=$(find . -name ".env" -o -name ".env.local" -o -name ".env.production" 2>/dev/null | wc -l)
if [ $ENV_FILES -eq 0 ]; then
    echo -e "   ${GREEN}✅ No .env files found (or properly ignored)${NC}"
else
    echo -e "   ${YELLOW}⚠️  Found $ENV_FILES .env file(s) - ensure they're in .gitignore${NC}"
    WARNINGS=$((WARNINGS + 1))
fi

# Check for node_modules
echo "   Checking for node_modules..."
if [ -d "node_modules" ]; then
    echo -e "   ${YELLOW}⚠️  node_modules exists - ensure it's in .gitignore${NC}"
    WARNINGS=$((WARNINGS + 1))
else
    echo -e "   ${GREEN}✅ No node_modules directory${NC}"
fi

# Check for log files
echo "   Checking for debug logs..."
LOG_FILES=$(find . -name "*-debug.log" 2>/dev/null | wc -l)
if [ $LOG_FILES -eq 0 ]; then
    echo -e "   ${GREEN}✅ No debug logs found (or properly ignored)${NC}"
else
    echo -e "   ${YELLOW}⚠️  Found $LOG_FILES log file(s) - ensure they're in .gitignore${NC}"
    WARNINGS=$((WARNINGS + 1))
fi

echo ""
echo "3️⃣ Checking Firebase config in code..."
FIREBASE_CONFIGS=$(grep -r "apiKey.*demo-key" --include="*.html" . 2>/dev/null | wc -l)
if [ $FIREBASE_CONFIGS -gt 0 ]; then
    echo -e "${GREEN}✅ Using 'demo-key' in Firebase config (SAFE)${NC}"
else
    echo -e "${YELLOW}⚠️  Check if Firebase config uses production keys${NC}"
    WARNINGS=$((WARNINGS + 1))
fi

echo ""
echo "4️⃣ Checking git status..."
if [ -d .git ]; then
    echo -e "${GREEN}✅ Git repository initialized${NC}"
    
    # Check if there are uncommitted changes
    UNCOMMITTED=$(git status --porcelain | wc -l)
    if [ $UNCOMMITTED -gt 0 ]; then
        echo -e "${YELLOW}⚠️  You have $UNCOMMITTED uncommitted changes${NC}"
    else
        echo -e "${GREEN}✅ No uncommitted changes${NC}"
    fi
else
    echo -e "${YELLOW}⚠️  Git not initialized yet${NC}"
    echo "   Run: git init"
    WARNINGS=$((WARNINGS + 1))
fi

echo ""
echo "5️⃣ Summary"
echo "=========="

if [ $ERRORS -eq 0 ] && [ $WARNINGS -eq 0 ]; then
    echo -e "${GREEN}✅ ALL CHECKS PASSED!${NC}"
    echo -e "${GREEN}🚀 SAFE TO PUSH TO GITHUB${NC}"
    echo ""
    echo "Next steps:"
    echo "  git add ."
    echo "  git commit -m 'Initial commit'"
    echo "  git remote add origin <your-repo-url>"
    echo "  git push -u origin main"
elif [ $ERRORS -eq 0 ]; then
    echo -e "${YELLOW}⚠️  $WARNINGS WARNING(S) - Review before pushing${NC}"
    echo -e "${GREEN}✅ No critical errors - Generally safe to push${NC}"
elif [ $ERRORS -gt 0 ]; then
    echo -e "${RED}❌ $ERRORS CRITICAL ERROR(S) FOUND!${NC}"
    echo -e "${RED}⛔ DO NOT PUSH TO GITHUB YET!${NC}"
    echo ""
    echo "Fix these issues first:"
    echo "  1. Remove/ignore sensitive files"
    echo "  2. Update .gitignore"
    echo "  3. Run this check again"
fi

echo ""
echo "📋 Read GIT_SECURITY_GUIDE.md for detailed information"
