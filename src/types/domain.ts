export type FaultSeverity = 'critical' | 'high' | 'medium' | 'low';
export type VehicleStatus = 'healthy' | 'warning' | 'critical';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type TechnicianStatus = 'busy' | 'available';
export type AppointmentStatus = 'scheduled' | 'in-progress' | 'completed' | 'cancelled';
export type ActivityType = 'ota' | 'fault' | 'service' | 'report';
export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';
export type UserRole = 'oem' | 'service' | 'owner';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  vehicleId?: string;
  createdAt: string;
}

export interface SensorReading {
  id?: string;
  vehicleId?: string;
  temperature_c: number;
  vibration_mms: number;
  rpm: number;
  pressure_bar: number;
  voltage_v: number;
  coolant_flow_lpm: number;
  recordedAt?: string;
}

export interface MLPrediction {
  id: string;
  vehicleId: string;
  readingId: string;
  modelVersion: string;
  datasetSource: string;
  predictedStatus: VehicleStatus;
  predictedFault: string;
  healthScore: number;
  confidence: number;
  anomalyScore: number;
  isAnomaly: boolean;
  probabilities: {
    status: Record<string, number>;
    fault: Record<string, number>;
  };
  explanation: string;
  createdAt: string;
}

export interface MLInfo {
  modelVersion: string;
  datasetSource: string;
  datasetNotice: string;
  trainedAt: string;
  totalSamples: number;
  statusAccuracy: number;
  statusMacroF1: number;
  faultAccuracy: number;
  faultMacroF1: number;
  featureImportances: Record<string, number>;
  workerStatus: {
    status: string;
    ready: boolean;
    error: string | null;
    modelVersion: string | null;
    datasetSource: string | null;
  } | null;
}

export interface Fault {
  id: string;
  vehicleId: string;
  title: string;
  category: string;
  severity: FaultSeverity;
  description: string;
  rootCause: string;
  status: 'open' | 'assigned' | 'resolved';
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
  lastReadingAt?: string;
  latestReading?: SensorReading;
  latestPrediction?: MLPrediction;
  faults: Fault[];
}

export interface FleetStats {
  totalVehicles: number;
  criticalCount: number;
  fleetHealthScore: number;
  aiAccuracy: number;
  modelVersion: string;
  datasetSource: string;
  totalReadings: number;
}

export interface AlertItem {
  id: string;
  vehicleId?: string;
  faultId?: string;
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
  specialty: string;
  status: TechnicianStatus;
  currentTask?: string;
}

export interface Appointment {
  id: string;
  time: string;
  vehicle: string;
  vehicleId?: string;
  technicianId?: string;
  serviceType: string;
  scheduledFor?: string;
  status: AppointmentStatus;
  priority: 'normal' | 'high' | 'urgent';
  createdByAgent: boolean;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  type: ActivityType;
  agent?: string;
  text: string;
  timestamp: string;
  time: string;
}

export interface CustomerNotification {
  id: string;
  userId?: string;
  vehicleId?: string;
  title: string;
  message: string;
  severity: string;
  read: boolean;
  createdAt: string;
}

export interface FeedbackItem {
  id: string;
  appointmentId?: string;
  vehicleId?: string;
  userId?: string;
  rating: number;
  comment: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  themes: string[];
  summary: string;
  createdAt: string;
}

export interface AgentStep {
  agent: string;
  status: 'ok' | 'skipped' | 'error';
  summary: string;
  durationMs: number;
}

export interface AgentRun {
  id: string;
  vehicleId?: string;
  triggerType: string;
  summary: string;
  steps: AgentStep[];
  durationMs: number;
  createdAt: string;
}

export interface ManufacturingReport {
  id: string;
  title: string;
  recurringDefect: string;
  affectedCount: number;
  severity: string;
  recommendation: string;
  metrics: Record<string, unknown>;
  createdAt: string;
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
  modelVersion: string;
  datasetSource: string;
}

export interface ServiceHubStatus {
  baysOccupied: number;
  baysTotal: number;
  partsPending: number;
  aiOnline: boolean;
}

export interface RealtimeSnapshot {
  fleetStats: FleetStats;
  mlInfo: MLInfo | null;
  vehicles: Vehicle[];
  alerts: AlertItem[];
  healthTrend: HealthTrendPoint[];
  faultCategories: FaultCategory[];
  technicians: Technician[];
  appointments: Appointment[];
  recentActivity: ActivityItem[];
  notifications: CustomerNotification[];
  feedback: FeedbackItem[];
  agentRuns: AgentRun[];
  manufacturingReports: ManufacturingReport[];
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
