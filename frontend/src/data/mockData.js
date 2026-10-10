// Mock data for the Water Tanker Management System
// Structured to match future FastAPI response formats

export const mockUsers = [
  // ── From seed_data.sql (actual DB records) ──────────────────────────────────
  { id: 1,  name: 'Admin User',     email: 'admin@watertanker.com',    role: 'admin',    phone: '9000000001', status: 'active',   avatar: null, lastLogin: '2026-09-27T11:00:00' },
  { id: 2,  name: 'Rajan Pillai',   email: 'rajan@gmail.com',          role: 'customer', phone: '9876543210', status: 'active',   avatar: null, lastLogin: '2026-09-26T10:15:00', address: '12, Gandhi Nagar, T. Nagar, Chennai - 600017' },
  { id: 3,  name: 'Meena Krishnan', email: 'meena.krishnan@gmail.com', role: 'customer', phone: '9876543211', status: 'active',   avatar: null, lastLogin: '2026-09-25T18:00:00', address: '45, Velachery Main Road, Chennai - 600042' },
  { id: 4,  name: 'Selvam Kumar',   email: 'selvam.driver@gmail.com',  role: 'driver',   phone: '9500001001', status: 'active',   avatar: null, lastLogin: '2026-09-27T06:00:00', licenseNumber: 'TN01-20180012345' },
  { id: 5,  name: 'Balan Murugan',  email: 'balan.driver@gmail.com',   role: 'driver',   phone: '9500001002', status: 'active',   avatar: null, lastLogin: '2026-09-27T06:30:00', licenseNumber: 'TN01-20200056789' },
];

export const mockTankers = [
  { id: 'TK-001', vehicleNumber: 'HR-06-AB-1234', capacity: 10000, currentLoad: 0, location: { lat: 28.4595, lng: 77.0266, address: 'Depot - Sector 44, Gurugram' }, driverId: 3, driverName: 'Amit Patel', status: 'available', fuelLevel: 85, lastMaintenance: '2026-09-15', nextMaintenance: '2026-10-15', utilization: 72, mileage: 45230, model: 'Tata 1612', year: 2023 },
  { id: 'TK-002', vehicleNumber: 'DL-04-CD-5678', capacity: 15000, currentLoad: 12000, location: { lat: 28.6139, lng: 77.2090, address: 'Connaught Place, Delhi' }, driverId: 4, driverName: 'Sanjay Verma', status: 'in_transit', fuelLevel: 62, lastMaintenance: '2026-09-10', nextMaintenance: '2026-10-10', utilization: 88, mileage: 62100, model: 'Ashok Leyland 1616', year: 2022 },
  { id: 'TK-003', vehicleNumber: 'HR-06-EF-9012', capacity: 8000, currentLoad: 0, location: { lat: 28.4089, lng: 77.0424, address: 'Depot - Sector 56, Gurugram' }, driverId: null, driverName: null, status: 'maintenance', fuelLevel: 45, lastMaintenance: '2026-09-25', nextMaintenance: '2026-10-25', utilization: 45, mileage: 38900, model: 'Tata 1109', year: 2024 },
  { id: 'TK-004', vehicleNumber: 'DL-04-GH-3456', capacity: 12000, currentLoad: 0, location: { lat: 28.5355, lng: 77.3910, address: 'Depot - Noida Sector 62' }, driverId: 8, driverName: 'Ravi Teja', status: 'available', fuelLevel: 90, lastMaintenance: '2026-09-20', nextMaintenance: '2026-10-20', utilization: 65, mileage: 29400, model: 'Eicher Pro 3015', year: 2024 },
  { id: 'TK-005', vehicleNumber: 'HR-06-IJ-7890', capacity: 20000, currentLoad: 18000, location: { lat: 28.4732, lng: 77.0151, address: 'Sector 29, Gurugram' }, driverId: 3, driverName: 'Amit Patel', status: 'in_transit', fuelLevel: 55, lastMaintenance: '2026-09-05', nextMaintenance: '2026-10-05', utilization: 92, mileage: 71500, model: 'BharatBenz 1617', year: 2021 },
  { id: 'TK-006', vehicleNumber: 'DL-04-KL-2345', capacity: 10000, currentLoad: 0, location: { lat: 28.6692, lng: 77.4538, address: 'Depot - Ghaziabad' }, driverId: null, driverName: null, status: 'offline', fuelLevel: 20, lastMaintenance: '2026-08-15', nextMaintenance: '2026-09-30', utilization: 30, mileage: 55200, model: 'Tata 1612', year: 2020 },
  { id: 'TK-007', vehicleNumber: 'HR-06-MN-6789', capacity: 12000, currentLoad: 0, location: { lat: 28.4595, lng: 77.0266, address: 'Depot - Sector 44, Gurugram' }, driverId: 4, driverName: 'Sanjay Verma', status: 'available', fuelLevel: 78, lastMaintenance: '2026-09-18', nextMaintenance: '2026-10-18', utilization: 58, mileage: 33100, model: 'Ashok Leyland 1616', year: 2023 },
  { id: 'TK-008', vehicleNumber: 'DL-04-OP-0123', capacity: 8000, currentLoad: 6500, location: { lat: 28.5672, lng: 77.3211, address: 'Mayur Vihar, Delhi' }, driverId: 8, driverName: 'Ravi Teja', status: 'assigned', fuelLevel: 70, lastMaintenance: '2026-09-22', nextMaintenance: '2026-10-22', utilization: 75, mileage: 41800, model: 'Eicher Pro 3015', year: 2023 },
];

export const mockOrders = [
  { id: 'ORD-2026-001', customerId: 2, customerName: 'Priya Sharma', quantity: 10000, location: { lat: 28.4595, lng: 77.0266, address: '42, MG Road, Sector 15, Gurugram' }, purpose: 'Residential Complex', requestDate: '2026-09-26T08:00:00', deliveryDate: '2026-09-26T14:00:00', priority: 'normal', isEmergency: false, status: 'in_transit', notes: 'Gate code: 4521', tankerId: 'TK-002', driverName: 'Sanjay Verma', estimatedETA: '2026-09-26T13:30:00' },
  { id: 'ORD-2026-002', customerId: 5, customerName: 'Meera Reddy', quantity: 5000, location: { lat: 28.6139, lng: 77.2090, address: '15, Park Street, Hyderabad' }, purpose: 'Construction Site', requestDate: '2026-09-26T07:30:00', deliveryDate: '2026-09-26T12:00:00', priority: 'high', isEmergency: false, status: 'delivered', notes: 'Contact site supervisor Ramesh', tankerId: 'TK-004', driverName: 'Ravi Teja', estimatedETA: null },
  { id: 'ORD-2026-003', customerId: 7, customerName: 'Anjali Gupta', quantity: 15000, location: { lat: 28.5355, lng: 77.3910, address: '78, Civil Lines, Delhi' }, purpose: 'Hospital', requestDate: '2026-09-26T06:00:00', deliveryDate: '2026-09-26T08:00:00', priority: 'emergency', isEmergency: true, status: 'delivered', notes: 'URGENT - Hospital water supply disrupted', tankerId: 'TK-005', driverName: 'Amit Patel', estimatedETA: null },
  { id: 'ORD-2026-004', customerId: 2, customerName: 'Priya Sharma', quantity: 8000, location: { lat: 28.4089, lng: 77.0424, address: '42, MG Road, Sector 15, Gurugram' }, purpose: 'Residential Complex', requestDate: '2026-09-26T09:00:00', deliveryDate: null, priority: 'normal', isEmergency: false, status: 'pending', notes: 'Afternoon delivery preferred', tankerId: null, driverName: null, estimatedETA: null },
  { id: 'ORD-2026-005', customerId: 5, customerName: 'Meera Reddy', quantity: 20000, location: { lat: 28.4732, lng: 77.0151, address: '15, Park Street, Hyderabad' }, purpose: 'Industrial Plant', requestDate: '2026-09-26T10:00:00', deliveryDate: null, priority: 'high', isEmergency: false, status: 'allocated', notes: 'Monthly contract order', tankerId: 'TK-005', driverName: 'Amit Patel', estimatedETA: '2026-09-26T16:00:00' },
  { id: 'ORD-2026-006', customerId: 7, customerName: 'Anjali Gupta', quantity: 6000, location: { lat: 28.6692, lng: 77.4538, address: '78, Civil Lines, Delhi' }, purpose: 'School', requestDate: '2026-09-26T08:30:00', deliveryDate: null, priority: 'normal', isEmergency: false, status: 'pending', notes: '', tankerId: null, driverName: null, estimatedETA: null },
  { id: 'ORD-2026-007', customerId: 2, customerName: 'Priya Sharma', quantity: 12000, location: { lat: 28.4595, lng: 77.0266, address: '42, MG Road, Sector 15, Gurugram' }, purpose: 'Wedding Venue', requestDate: '2026-09-26T11:00:00', deliveryDate: null, priority: 'high', isEmergency: false, status: 'confirmed', notes: 'Event on 27th, need by evening', tankerId: 'TK-001', driverName: 'Amit Patel', estimatedETA: '2026-09-26T17:00:00' },
  { id: 'ORD-2026-008', customerId: 5, customerName: 'Meera Reddy', quantity: 10000, location: { lat: 28.5672, lng: 77.3211, address: '15, Park Street, Hyderabad' }, purpose: 'Apartment Complex', requestDate: '2026-09-25T14:00:00', deliveryDate: '2026-09-25T18:30:00', priority: 'normal', isEmergency: false, status: 'delivered', notes: '', tankerId: 'TK-007', driverName: 'Sanjay Verma', estimatedETA: null },
  { id: 'ORD-2026-009', customerId: 7, customerName: 'Anjali Gupta', quantity: 5000, location: { lat: 28.6139, lng: 77.2090, address: '78, Civil Lines, Delhi' }, purpose: 'Community Hall', requestDate: '2026-09-25T10:00:00', deliveryDate: null, priority: 'low', isEmergency: false, status: 'cancelled', notes: 'Event cancelled', tankerId: null, driverName: null, estimatedETA: null },
  { id: 'ORD-2026-010', customerId: 2, customerName: 'Priya Sharma', quantity: 15000, location: { lat: 28.4595, lng: 77.0266, address: '42, MG Road, Sector 15, Gurugram' }, purpose: 'Construction Site', requestDate: '2026-09-26T12:00:00', deliveryDate: null, priority: 'emergency', isEmergency: true, status: 'pending', notes: 'EMERGENCY - Fire hydrant supply needed', tankerId: null, driverName: null, estimatedETA: null },
];

export const mockDrivers = [
  { id: 3, name: 'Amit Patel', email: 'amit@driver.com', phone: '+91 98765 43212', licenseNumber: 'HR-0620210012345', status: 'on_duty', assignedTanker: 'TK-001', location: { lat: 28.4595, lng: 77.0266, address: 'Sector 44, Gurugram' }, totalDeliveries: 342, rating: 4.8, joinDate: '2023-03-15', todayDeliveries: 3, experience: '3.5 years' },
  { id: 4, name: 'Sanjay Verma', email: 'sanjay@driver.com', phone: '+91 98765 43213', licenseNumber: 'DL-0420210054321', status: 'on_duty', assignedTanker: 'TK-002', location: { lat: 28.6139, lng: 77.2090, address: 'Connaught Place, Delhi' }, totalDeliveries: 518, rating: 4.6, joinDate: '2022-01-10', todayDeliveries: 2, experience: '4.7 years' },
  { id: 6, name: 'Vikram Singh', email: 'vikram@driver.com', phone: '+91 98765 43215', licenseNumber: 'RJ-1420210098765', status: 'off_duty', assignedTanker: null, location: null, totalDeliveries: 186, rating: 4.3, joinDate: '2024-06-20', todayDeliveries: 0, experience: '2.3 years' },
  { id: 8, name: 'Ravi Teja', email: 'ravi@driver.com', phone: '+91 98765 43217', licenseNumber: 'AP-2820210076543', status: 'on_delivery', assignedTanker: 'TK-004', location: { lat: 28.5672, lng: 77.3211, address: 'Mayur Vihar, Delhi' }, totalDeliveries: 275, rating: 4.9, joinDate: '2023-08-01', todayDeliveries: 4, experience: '3.2 years' },
];

export const mockAllocations = [
  { id: 'ALLOC-001', orderId: 'ORD-2026-001', tankerId: 'TK-002', driverId: 4, driverName: 'Sanjay Verma', tankerCapacity: 15000, orderQuantity: 10000, distance: 12.5, estimatedTime: 45, status: 'active', allocatedAt: '2026-09-26T09:30:00', factors: { priorityScore: 60, distanceScore: 85, capacityMatch: 90, availability: 100 } },
  { id: 'ALLOC-002', orderId: 'ORD-2026-005', tankerId: 'TK-005', driverId: 3, driverName: 'Amit Patel', tankerCapacity: 20000, orderQuantity: 20000, distance: 8.2, estimatedTime: 30, status: 'active', allocatedAt: '2026-09-26T10:30:00', factors: { priorityScore: 80, distanceScore: 92, capacityMatch: 100, availability: 100 } },
  { id: 'ALLOC-003', orderId: 'ORD-2026-007', tankerId: 'TK-001', driverId: 3, driverName: 'Amit Patel', tankerCapacity: 10000, orderQuantity: 12000, distance: 5.1, estimatedTime: 20, status: 'pending', allocatedAt: '2026-09-26T11:30:00', factors: { priorityScore: 75, distanceScore: 95, capacityMatch: 83, availability: 80 } },
];

export const mockDeliveries = [
  { id: 'DEL-001', orderId: 'ORD-2026-003', tankerId: 'TK-005', driverId: 3, driverName: 'Amit Patel', customerName: 'Anjali Gupta', quantity: 15000, pickup: { address: 'Depot - Sector 44, Gurugram', time: '2026-09-26T06:15:00' }, destination: { address: '78, Civil Lines, Delhi', time: '2026-09-26T07:45:00' }, status: 'delivered', distance: 22.3, timeline: [ { status: 'assigned', time: '2026-09-26T06:05:00', note: 'Order assigned to driver' }, { status: 'picked_up', time: '2026-09-26T06:15:00', note: 'Water loaded at depot' }, { status: 'in_transit', time: '2026-09-26T06:20:00', note: 'En route to destination' }, { status: 'arrived', time: '2026-09-26T07:40:00', note: 'Arrived at delivery location' }, { status: 'delivered', time: '2026-09-26T07:45:00', note: 'Delivery completed successfully' } ] },
  { id: 'DEL-002', orderId: 'ORD-2026-001', tankerId: 'TK-002', driverId: 4, driverName: 'Sanjay Verma', customerName: 'Priya Sharma', quantity: 10000, pickup: { address: 'Depot - Sector 44, Gurugram', time: '2026-09-26T10:00:00' }, destination: { address: '42, MG Road, Sector 15, Gurugram', time: null }, status: 'in_transit', distance: 12.5, timeline: [ { status: 'assigned', time: '2026-09-26T09:30:00', note: 'Order assigned to driver' }, { status: 'picked_up', time: '2026-09-26T10:00:00', note: 'Water loaded at depot' }, { status: 'in_transit', time: '2026-09-26T10:10:00', note: 'En route to destination' } ] },
  { id: 'DEL-003', orderId: 'ORD-2026-002', tankerId: 'TK-004', driverId: 8, driverName: 'Ravi Teja', customerName: 'Meera Reddy', quantity: 5000, pickup: { address: 'Depot - Noida Sector 62', time: '2026-09-26T09:00:00' }, destination: { address: '15, Park Street, Hyderabad', time: '2026-09-26T11:30:00' }, status: 'delivered', distance: 18.7, timeline: [ { status: 'assigned', time: '2026-09-26T08:30:00', note: 'Order assigned to driver' }, { status: 'picked_up', time: '2026-09-26T09:00:00', note: 'Water loaded at depot' }, { status: 'in_transit', time: '2026-09-26T09:15:00', note: 'En route to destination' }, { status: 'arrived', time: '2026-09-26T11:20:00', note: 'Arrived at delivery location' }, { status: 'delivered', time: '2026-09-26T11:30:00', note: 'Delivery completed successfully' } ] },
  { id: 'DEL-004', orderId: 'ORD-2026-008', tankerId: 'TK-007', driverId: 4, driverName: 'Sanjay Verma', customerName: 'Meera Reddy', quantity: 10000, pickup: { address: 'Depot - Sector 44, Gurugram', time: '2026-09-25T15:00:00' }, destination: { address: '15, Park Street, Hyderabad', time: '2026-09-25T18:30:00' }, status: 'delivered', distance: 25.1, timeline: [ { status: 'assigned', time: '2026-09-25T14:30:00', note: 'Order assigned to driver' }, { status: 'picked_up', time: '2026-09-25T15:00:00', note: 'Water loaded at depot' }, { status: 'in_transit', time: '2026-09-25T15:10:00', note: 'En route to destination' }, { status: 'arrived', time: '2026-09-25T18:20:00', note: 'Arrived at delivery location' }, { status: 'delivered', time: '2026-09-25T18:30:00', note: 'Delivery completed successfully' } ] },
];

export const mockPredictions = {
  daily: [
    { date: '2026-09-20', actual: 85000, predicted: 82000 },
    { date: '2026-09-21', actual: 72000, predicted: 75000 },
    { date: '2026-09-22', actual: 68000, predicted: 70000 },
    { date: '2026-09-23', actual: 91000, predicted: 88000 },
    { date: '2026-09-24', actual: 95000, predicted: 92000 },
    { date: '2026-09-25', actual: 88000, predicted: 90000 },
    { date: '2026-09-26', actual: 78000, predicted: 85000 },
    { date: '2026-09-27', actual: null, predicted: 87000 },
    { date: '2026-09-28', actual: null, predicted: 82000 },
    { date: '2026-09-29', actual: null, predicted: 79000 },
    { date: '2026-09-30', actual: null, predicted: 91000 },
  ],
  weekly: [
    { week: 'Week 35', actual: 520000, predicted: 510000 },
    { week: 'Week 36', actual: 545000, predicted: 530000 },
    { week: 'Week 37', actual: 498000, predicted: 515000 },
    { week: 'Week 38', actual: 577000, predicted: 560000 },
    { week: 'Week 39', actual: null, predicted: 570000 },
  ],
  areaWise: [
    { area: 'Gurugram - Sector 1-30', demand: 35000, trend: 'increasing', priority: 'high' },
    { area: 'Gurugram - Sector 31-60', demand: 28000, trend: 'stable', priority: 'normal' },
    { area: 'Delhi - South', demand: 42000, trend: 'increasing', priority: 'high' },
    { area: 'Delhi - North', demand: 31000, trend: 'decreasing', priority: 'normal' },
    { area: 'Delhi - East', demand: 25000, trend: 'stable', priority: 'low' },
    { area: 'Noida', demand: 38000, trend: 'increasing', priority: 'high' },
    { area: 'Ghaziabad', demand: 22000, trend: 'stable', priority: 'normal' },
    { area: 'Faridabad', demand: 18000, trend: 'decreasing', priority: 'low' },
  ],
};

export const mockAnalytics = {
  orderTrends: [
    { month: 'Apr', orders: 120, delivered: 115, cancelled: 5 },
    { month: 'May', orders: 145, delivered: 138, cancelled: 7 },
    { month: 'Jun', orders: 180, delivered: 170, cancelled: 10 },
    { month: 'Jul', orders: 210, delivered: 200, cancelled: 10 },
    { month: 'Aug', orders: 195, delivered: 188, cancelled: 7 },
    { month: 'Sep', orders: 165, delivered: 155, cancelled: 10 },
  ],
  demandByArea: [
    { area: 'Gurugram', demand: 63000 },
    { area: 'Delhi South', demand: 42000 },
    { area: 'Noida', demand: 38000 },
    { area: 'Delhi North', demand: 31000 },
    { area: 'Delhi East', demand: 25000 },
    { area: 'Ghaziabad', demand: 22000 },
    { area: 'Faridabad', demand: 18000 },
  ],
  tankerUtilization: [
    { tanker: 'TK-001', utilization: 72, trips: 18 },
    { tanker: 'TK-002', utilization: 88, trips: 24 },
    { tanker: 'TK-003', utilization: 45, trips: 10 },
    { tanker: 'TK-004', utilization: 65, trips: 15 },
    { tanker: 'TK-005', utilization: 92, trips: 28 },
    { tanker: 'TK-006', utilization: 30, trips: 6 },
    { tanker: 'TK-007', utilization: 58, trips: 14 },
    { tanker: 'TK-008', utilization: 75, trips: 20 },
  ],
  deliveryPerformance: {
    onTime: 85,
    delayed: 12,
    failed: 3,
    averageTime: 52,
  },
  emergencyStats: [
    { month: 'Apr', count: 3, avgResponseTime: 28 },
    { month: 'May', count: 5, avgResponseTime: 24 },
    { month: 'Jun', count: 8, avgResponseTime: 22 },
    { month: 'Jul', count: 6, avgResponseTime: 20 },
    { month: 'Aug', count: 4, avgResponseTime: 18 },
    { month: 'Sep', count: 7, avgResponseTime: 19 },
  ],
};

export const mockDashboardStats = {
  totalOrders: 1247,
  pendingOrders: 24,
  availableTankers: 4,
  activeDeliveries: 8,
  emergencyOrders: 3,
  todaysDemand: 85000,
  totalTankers: 8,
  totalDrivers: 4,
  deliveredToday: 12,
  totalRevenue: 2450000,
};

export const ORDER_STATUSES = ['pending', 'allocated', 'confirmed', 'in_transit', 'delivered', 'cancelled'];
export const ORDER_PRIORITIES = ['emergency', 'high', 'normal', 'low'];
export const TANKER_STATUSES = ['available', 'assigned', 'in_transit', 'maintenance', 'offline'];
export const DRIVER_STATUSES = ['on_duty', 'on_delivery', 'off_duty', 'on_leave'];
export const DELIVERY_STATUSES = ['assigned', 'picked_up', 'in_transit', 'arrived', 'delivered'];
