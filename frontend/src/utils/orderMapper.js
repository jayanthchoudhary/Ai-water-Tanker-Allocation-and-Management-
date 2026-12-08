/**
 * Normalizes backend database order records into frontend representation.
 */
export function mapBackendOrder(o) {
  if (!o) return null;
  const isNumericId = typeof o.id === 'number' || /^\d+$/.test(o.id);
  const formattedId = isNumericId ? `ORD-2026-${String(o.id).padStart(3, '0')}` : o.id;

  let emergencyReason = o.emergencyReason || null;
  if (!emergencyReason && o.special_notes && o.special_notes.includes('[AI Auto-Detected')) {
    const lines = o.special_notes.split('\n');
    const aiLine = lines.find(l => l.includes('[AI Auto-Detected'));
    if (aiLine) emergencyReason = aiLine;
  }

  return {
    id: formattedId,
    rawId: o.id,
    customerId: o.customer_id ?? o.customerId,
    customerName: o.customer_name || o.customerName || (o.customer?.user?.name) || 'Customer',
    quantity: o.quantity_litres ?? o.quantity ?? 10000,
    purpose: o.purpose || 'Residential Complex',
    priority: o.priority || 'normal',
    isEmergency: Boolean(o.is_emergency ?? o.isEmergency),
    emergencyReason: emergencyReason,
    requestDate: o.requested_datetime || o.requestDate || o.created_at || new Date().toISOString(),
    deliveryDate: o.scheduled_datetime || o.deliveryDate || null,
    status: o.status || 'pending',
    notes: o.special_notes ?? o.notes ?? '',
    location: o.delivery_location
      ? {
          address: o.delivery_location.address,
          area: o.delivery_location.area,
          city: o.delivery_location.city,
          lat: o.delivery_location.latitude,
          lng: o.delivery_location.longitude,
        }
      : (o.location || { address: 'Address on record' }),
    tankerId: o.tracking_info?.tanker_id || o.tankerId || null,
    tankerVehicle: o.tracking_info?.tanker_vehicle || null,
    tankerCoords: o.tracking_info?.driver_coords || o.tracking_info?.tanker_coords || null,
    driverCoords: o.tracking_info?.driver_coords || o.tracking_info?.tanker_coords || null,
    hasLiveGps: o.tracking_info?.has_live_gps ?? false,
    lastGpsUpdate: o.tracking_info?.last_gps_update || null,
    driverName: o.tracking_info?.driver_name || o.driverName || null,
    driverPhone: o.tracking_info?.driver_phone || null,
    estimatedETA: o.tracking_info?.estimated_travel_min ? `${o.tracking_info.estimated_travel_min} min` : (o.estimatedETA || null),
    estimatedDistanceKm: o.tracking_info?.estimated_distance_km ?? null,
    deliveryStatus: o.tracking_info?.delivery_status || null,
    routeSequence: o.tracking_info?.route_sequence || null,
    routeGeometry: o.tracking_info?.route_geometry || null,
    assignedOperatorId: o.assigned_operator_id ?? o.assignedOperatorId ?? null,
    operatorName: o.operator_name ?? o.operatorName ?? null,
    zone: o.zone ?? null,
  };
}

