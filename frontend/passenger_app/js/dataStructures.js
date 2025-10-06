// ==================== DATA STRUCTURES & ALGORITHMS ====================

// 1. MIN-HEAP PRIORITY QUEUE for Ticket Booking
class PriorityQueue {
    constructor() {
        this.heap = [];
    }

    // Get parent index
    getParentIndex(index) {
        return Math.floor((index - 1) / 2);
    }

    // Get left child index
    getLeftChildIndex(index) {
        return 2 * index + 1;
    }

    // Get right child index
    getRightChildIndex(index) {
        return 2 * index + 2;
    }

    // Swap elements
    swap(index1, index2) {
        [this.heap[index1], this.heap[index2]] = [this.heap[index2], this.heap[index1]];
    }

    // Insert element with priority
    enqueue(element, priority) {
        const node = { element, priority };
        this.heap.push(node);
        this.heapifyUp(this.heap.length - 1);
    }

    // Heapify up (bubble up)
    heapifyUp(index) {
        while (index > 0) {
            const parentIndex = this.getParentIndex(index);
            if (this.heap[parentIndex].priority <= this.heap[index].priority) {
                break;
            }
            this.swap(parentIndex, index);
            index = parentIndex;
        }
    }

    // Remove and return highest priority element
    dequeue() {
        if (this.isEmpty()) {
            return null;
        }

        if (this.heap.length === 1) {
            return this.heap.pop();
        }

        const root = this.heap[0];
        this.heap[0] = this.heap.pop();
        this.heapifyDown(0);
        return root;
    }

    // Heapify down (bubble down)
    heapifyDown(index) {
        while (this.getLeftChildIndex(index) < this.heap.length) {
            let smallerChildIndex = this.getLeftChildIndex(index);
            const rightChildIndex = this.getRightChildIndex(index);

            if (
                rightChildIndex < this.heap.length &&
                this.heap[rightChildIndex].priority < this.heap[smallerChildIndex].priority
            ) {
                smallerChildIndex = rightChildIndex;
            }

            if (this.heap[index].priority <= this.heap[smallerChildIndex].priority) {
                break;
            }

            this.swap(index, smallerChildIndex);
            index = smallerChildIndex;
        }
    }

    // Peek at highest priority element
    peek() {
        return this.isEmpty() ? null : this.heap[0];
    }

    // Check if empty
    isEmpty() {
        return this.heap.length === 0;
    }

    // Get size
    size() {
        return this.heap.length;
    }

    // Get all elements (for display)
    getAll() {
        return this.heap.map(node => node.element);
    }
}

// 2. BOOKING PRIORITY MANAGER using Min-Heap
class BookingPriorityManager {
    constructor() {
        this.priorityQueue = new PriorityQueue();
        this.loyaltyTierPriority = {
            'platinum': 1,  // Highest priority
            'gold': 2,
            'silver': 3,
            'bronze': 4     // Lowest priority
        };
    }

    // Add booking request to queue
    addBookingRequest(passenger, bookingDetails) {
        const priority = this.calculatePriority(passenger);
        const booking = {
            passenger: passenger,
            details: bookingDetails,
            timestamp: Date.now(),
            priority: priority
        };
        
        this.priorityQueue.enqueue(booking, priority);
        console.log(`Booking added to queue: ${passenger.name} (Priority: ${priority})`);
        return booking;
    }

    // Calculate priority based on loyalty tier and other factors
    calculatePriority(passenger) {
        const tierPriority = this.loyaltyTierPriority[passenger.loyaltyTier] || 5;
        
        // Lower number = higher priority
        // Adjust priority based on:
        // - Loyalty tier
        // - Total bookings (frequent travelers get slight boost)
        // - RFM segment
        
        let priority = tierPriority;
        
        // VIP passengers get highest priority
        if (passenger.rfmScore?.segment === 'VIP') {
            priority = Math.max(1, priority - 0.5);
        }
        
        // Bonus for frequent travelers
        if (passenger.totalBookings > 20) {
            priority = Math.max(1, priority - 0.3);
        }
        
        return priority;
    }

    // Process next booking (highest priority)
    processNextBooking() {
        const nextBooking = this.priorityQueue.dequeue();
        if (nextBooking) {
            console.log(`Processing booking for: ${nextBooking.element.passenger.name}`);
            return nextBooking.element;
        }
        return null;
    }

    // Get queue size
    getQueueSize() {
        return this.priorityQueue.size();
    }

    // Get all pending bookings
    getPendingBookings() {
        return this.priorityQueue.getAll();
    }
}

// 3. SLIDING WINDOW ALGORITHM for Recent Activity Metrics
class ActivityMetricsAnalyzer {
    constructor() {
        this.windowSize = 7; // 7-day window
    }

    // Calculate 7-day activity metrics using sliding window
    calculateRecentActivity(activities) {
        if (!activities || activities.length === 0) {
            return {
                totalBookings: 0,
                totalRevenue: 0,
                avgDailyBookings: 0,
                avgDailyRevenue: 0,
                trend: 'stable'
            };
        }

        const now = Date.now();
        const windowStart = now - (this.windowSize * 24 * 60 * 60 * 1000); // 7 days ago

        // Filter activities within the window
        const recentActivities = activities.filter(activity => {
            const activityDate = activity.date instanceof Date ? 
                activity.date.getTime() : 
                new Date(activity.date).getTime();
            return activityDate >= windowStart;
        });

        // Calculate metrics
        const totalBookings = recentActivities.length;
        const totalRevenue = recentActivities.reduce((sum, a) => sum + (a.amount || 0), 0);
        const avgDailyBookings = totalBookings / this.windowSize;
        const avgDailyRevenue = totalRevenue / this.windowSize;

        // Determine trend (compare first half vs second half of window)
        const halfWindow = Math.floor(this.windowSize / 2);
        const midPoint = now - (halfWindow * 24 * 60 * 60 * 1000);
        
        const firstHalf = recentActivities.filter(a => {
            const date = a.date instanceof Date ? a.date.getTime() : new Date(a.date).getTime();
            return date < midPoint;
        });
        
        const secondHalf = recentActivities.filter(a => {
            const date = a.date instanceof Date ? a.date.getTime() : new Date(a.date).getTime();
            return date >= midPoint;
        });

        let trend = 'stable';
        if (secondHalf.length > firstHalf.length * 1.2) {
            trend = 'increasing';
        } else if (secondHalf.length < firstHalf.length * 0.8) {
            trend = 'decreasing';
        }

        return {
            totalBookings,
            totalRevenue: Math.round(totalRevenue),
            avgDailyBookings: Math.round(avgDailyBookings * 10) / 10,
            avgDailyRevenue: Math.round(avgDailyRevenue),
            trend,
            windowDays: this.windowSize,
            firstHalfBookings: firstHalf.length,
            secondHalfBookings: secondHalf.length
        };
    }

    // Get day-by-day breakdown
    getDailyBreakdown(activities) {
        const now = Date.now();
        const breakdown = [];

        for (let i = 0; i < this.windowSize; i++) {
            const dayStart = now - ((i + 1) * 24 * 60 * 60 * 1000);
            const dayEnd = now - (i * 24 * 60 * 60 * 1000);

            const dayActivities = activities.filter(activity => {
                const activityDate = activity.date instanceof Date ? 
                    activity.date.getTime() : 
                    new Date(activity.date).getTime();
                return activityDate >= dayStart && activityDate < dayEnd;
            });

            const dayRevenue = dayActivities.reduce((sum, a) => sum + (a.amount || 0), 0);

            breakdown.unshift({
                day: new Date(dayStart).toLocaleDateString(),
                bookings: dayActivities.length,
                revenue: Math.round(dayRevenue)
            });
        }

        return breakdown;
    }
}

// 4. GRAPH/BFS for Railway Network and Referral Analysis
class GraphAnalyzer {
    constructor() {
        this.adjacencyList = new Map();
    }

    // Add vertex
    addVertex(vertex) {
        if (!this.adjacencyList.has(vertex)) {
            this.adjacencyList.set(vertex, []);
        }
    }

    // Add edge (undirected)
    addEdge(vertex1, vertex2, weight = 1) {
        this.addVertex(vertex1);
        this.addVertex(vertex2);
        
        this.adjacencyList.get(vertex1).push({ node: vertex2, weight });
        this.adjacencyList.get(vertex2).push({ node: vertex1, weight });
    }

    // BFS for shortest path
    bfs(start, end) {
        if (!this.adjacencyList.has(start) || !this.adjacencyList.has(end)) {
            return { path: [], distance: Infinity };
        }

        const queue = [{ node: start, path: [start] }];
        const visited = new Set([start]);

        while (queue.length > 0) {
            const { node, path } = queue.shift();

            if (node === end) {
                return { path, distance: path.length - 1 };
            }

            const neighbors = this.adjacencyList.get(node) || [];
            for (const neighbor of neighbors) {
                if (!visited.has(neighbor.node)) {
                    visited.add(neighbor.node);
                    queue.push({
                        node: neighbor.node,
                        path: [...path, neighbor.node]
                    });
                }
            }
        }

        return { path: [], distance: Infinity };
    }

    // DFS for exploring all connected nodes
    dfs(start, visited = new Set()) {
        if (!this.adjacencyList.has(start)) {
            return [];
        }

        visited.add(start);
        const result = [start];

        const neighbors = this.adjacencyList.get(start) || [];
        for (const neighbor of neighbors) {
            if (!visited.has(neighbor.node)) {
                result.push(...this.dfs(neighbor.node, visited));
            }
        }

        return result;
    }

    // Find all nodes within certain distance (for referral network)
    findNodesWithinDistance(start, maxDistance) {
        if (!this.adjacencyList.has(start)) {
            return [];
        }

        const queue = [{ node: start, distance: 0 }];
        const visited = new Set([start]);
        const result = [];

        while (queue.length > 0) {
            const { node, distance } = queue.shift();

            if (distance <= maxDistance) {
                result.push({ node, distance });

                const neighbors = this.adjacencyList.get(node) || [];
                for (const neighbor of neighbors) {
                    if (!visited.has(neighbor.node)) {
                        visited.add(neighbor.node);
                        queue.push({
                            node: neighbor.node,
                            distance: distance + 1
                        });
                    }
                }
            }
        }

        return result;
    }
}

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        PriorityQueue,
        BookingPriorityManager,
        ActivityMetricsAnalyzer,
        GraphAnalyzer
    };
}
