export type FaultSeverity = 'critical' | 'high' | 'medium' | 'low';
export type VehicleStatus = 'healthy' | 'warning' | 'critical';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type TechnicianStatus = 'busy' | 'available';
export type AppointmentStatus = 'scheduled' | 'in-progress' | 'waiting';
export type ActivityType = 'ota' | 'fault' | 'service' | 'report';
export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface Fault {
  id: string;
  vehicleId: string;
  title: string;
  severity: FaultSeverity;
  description: string;
  detectedAt: string;
  assignedTechnicianId?: string;
}

export interface Vehicle {
  id: string;
  name: string;
  licensePlate: string;
  healthScore: number;
  status: VehicleStatus;
  bay?: string;
  faults: Fault[];
}

export interface FleetStats {
  totalVehicles: number;
  criticalCount: number;
  fleetHealthScore: number;
  aiAccuracy: number;
}

export interface AlertItem {
  id: string;
  vehicleId?: string;
  title: string;
  target: string;
  subtitle: string;
  severity: AlertSeverity;
  createdAt: string;
  acknowledged: boolean;
}

export interface HealthTrendPoint {
  day: string;
  score: number;
}

export interface FaultCategory {
  name: string;
  value: number;
}

export interface Technician {
  id: string;
  name: string;
  avatarSeed: string;
  status: TechnicianStatus;
  currentTask?: string;
}

export interface Appointment {
  id: string;
  time: string;
  vehicle: string;
  vehicleId?: string;
  serviceType: string;
  status: AppointmentStatus;
}

export interface ActivityItem {
  id: string;
  type: ActivityType;
  text: string;
  timestamp: string;
  time: string;
}

export interface AIInsight {
  id: string;
  vehicleId: string;
  vehicleName: string;
  licensePlate: string;
  title: string;
  confidence: number;
  description: string;
  rootCause: string;
  detectedAt: string;
}

export interface ServiceHubStatus {
  baysOccupied: number;
  baysTotal: number;
  partsPending: number;
  aiOnline: boolean;
}

export interface RealtimeSnapshot {
  fleetStats: FleetStats;
  vehicles: Vehicle[];
  alerts: AlertItem[];
  healthTrend: HealthTrendPoint[];
  faultCategories: FaultCategory[];
  technicians: Technician[];
  appointments: Appointment[];
  recentActivity: ActivityItem[];
  aiInsight: AIInsight;
  serviceHub: ServiceHubStatus;
  connectedClients: number;
  updatedAt: string;
}

export interface SnapshotMessage {
  type: 'snapshot';
  payload: RealtimeSnapshot;
}

export interface PongMessage {
  type: 'pong';
  timestamp: string;
}

export type WebSocketMessage = SnapshotMessage | PongMessage;
