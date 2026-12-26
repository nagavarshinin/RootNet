import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bot,
  Brain,
  Car,
  CheckCircle2,
  Factory,
  FileText,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { HealthScoreGauge } from '../components/HealthScoreGauge';
import { StatCard } from '../components/StatCard';
import { AIInsightCard } from '../components/AIInsightCard';
import { AlertCard } from '../components/AlertCard';
import { ChartCard } from '../components/ChartCard';
import { VehicleCard } from '../components/VehicleCard';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { RealtimeFallback } from '../components/RealtimeFallback';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
} from 'recharts';
import { useRealtime } from '../context/useRealtime';
import { useAuth } from '../context/useAuth';
import type { ActivityType, AlertItem, SensorReading, Vehicle } from '../types/domain';

type DashboardSection = 'overview' | 'vehicles' | 'alerts' | 'agents' | 'insights';
type AlertFilter = 'all' | 'critical' | 'warning' | 'info' | 'done';
type ChartView = 'both' | 'trend' | 'problems';

const SENSOR_PRESETS: Record<string, SensorReading> = {
  Healthy: {
    temperature_c: 37,
    vibration_mms: 1.6,
    rpm: 2650,
    pressure_bar: 3.25,
    voltage_v: 400,
    coolant_flow_lpm: 12.9,
  },
  'Battery Heat': {
    temperature_c: 91,
    vibration_mms: 2.8,
    rpm: 3400,
    pressure_bar: 3.0,
    voltage_v: 352,
    coolant_flow_lpm: 9.0,
  },
  'Coolant Warning': {
    temperature_c: 66,
    vibration_mms: 2.2,
    rpm: 3000,
    pressure_bar: 2.4,
    voltage_v: 389,
    coolant_flow_lpm: 6.2,
  },
  'High Vibration': {
    temperature_c: 61,
    vibration_mms: 8.6,
    rpm: 4850,
    pressure_bar: 2.95,
    voltage_v: 391,
    coolant_flow_lpm: 11.1,
  },
};

function getActivityVisual(type: ActivityType) {
  switch (type) {
    case 'ota':
      return { icon: CheckCircle2, color: 'text-status-healthy' };
    case 'fault':
      return { icon: AlertCircle, color: 'text-status-critical' };
    case 'service':
      return { icon: Wrench, color: 'text-status-info' };
    default:
      return { icon: FileText, color: 'text-text-secondary' };
  }
}

function getPlainFleetSummary(score: number): string {
  if (score >= 90) return 'Great shape — almost all cars are running smoothly.';
  if (score >= 75) return 'Mostly healthy — a few cars need routine checks.';
  return 'Attention needed — several cars should be inspected soon.';
}

function getFriendlyVehicleNote(vehicle: Vehicle): string {
  if (vehicle.healthScore >= 80) return 'Running smoothly with no urgent issues.';
  if (vehicle.healthScore >= 45) return 'Should be checked soon so a small issue does not grow.';
  return 'Needs urgent attention before normal driving.';
}

export const OemDashboard: React.FC = () => {
  const {
    snapshot,
    searchQuery,
    setSearchQuery,
    acknowledgeAlert,
    runDiagnostics,
    submitTelemetry,
    generateManufacturingReport,
  } = useRealtime();
  const { user, openAuthModal } = useAuth();

  const [section, setSection] = useState<DashboardSection>('overview');
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('all');
  const [chartView, setChartView] = useState<ChartView>('both');

  const [selectedAlert, setSelectedAlert] = useState<AlertItem | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [isInsightOpen, setIsInsightOpen] = useState(false);
  const [isTelemetryOpen, setIsTelemetryOpen] = useState(false);
  const [telemetryVehicleId, setTelemetryVehicleId] = useState('v3');
  const [sensorForm, setSensorForm] = useState<SensorReading>(SENSOR_PRESETS['Healthy']);
  const [isRunningCheck, setIsRunningCheck] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const q = searchQuery.trim().toLowerCase();

  const filteredAlerts = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.alerts.filter((a) => {
      if (alertFilter === 'done') {
        if (!a.acknowledged) return false;
      } else {
        if (a.acknowledged) return false;
        if (alertFilter !== 'all' && a.severity !== alertFilter) return false;
      }
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.target.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q)
      );
    });
  }, [snapshot, alertFilter, q]);

  const filteredVehicles = useMemo(() => {
    if (!snapshot) return [];
    if (!q) return snapshot.vehicles;
    return snapshot.vehicles.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.licensePlate.toLowerCase().includes(q) ||
        v.faults.some((f) => f.title.toLowerCase().includes(q))
    );
  }, [snapshot, q]);

  if (!snapshot) {
    return (
      <DashboardLayout>
        <RealtimeFallback />
      </DashboardLayout>
    );
  }

  const {
    fleetStats,
    mlInfo,
    healthTrend,
    faultCategories,
    aiInsight,
    recentActivity,
    vehicles,
    agentRuns,
    manufacturingReports,
    feedback,
    updatedAt,
  } = snapshot;

  const insightVehicle = vehicles.find((v) => v.id === aiInsight.vehicleId);
  const activeVehicleModalData = selectedVehicle
    ? vehicles.find((v) => v.id === selectedVehicle.id) || selectedVehicle
    : null;
  const urgentVehicle = vehicles.find((v) => v.status === 'critical') || vehicles.find((v) => v.faults.length > 0);
  const openAlertsCount = snapshot.alerts.filter((a) => !a.acknowledged).length;

  const ensureAuth = () => {
    if (!user) {
      openAuthModal();
      return false;
    }
    return true;
  };

  const handleAcknowledge = async (alertId: string) => {
    if (!ensureAuth()) return;
    try {
      await acknowledgeAlert(alertId);
      setSelectedAlert(null);
      setActionError(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to mark alert done.');
    }
  };

  const handleRunVehicleCheck = async (vehicleId: string) => {
    if (!ensureAuth()) return;
    setIsRunningCheck(true);
    setActionError(null);
    try {
      await runDiagnostics(vehicleId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Health check failed.');
    } finally {
      setIsRunningCheck(false);
    }
  };

  const handleSubmitTelemetry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureAuth()) return;
    setIsRunningCheck(true);
    setActionError(null);
    try {
      await submitTelemetry(telemetryVehicleId, sensorForm);
      setIsTelemetryOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Sensor submission failed.');
    } finally {
      setIsRunningCheck(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!ensureAuth()) return;
    setIsGeneratingReport(true);
    setActionError(null);
    try {
      await generateManufacturingReport();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const sectionTabs: { id: DashboardSection; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'vehicles', label: `Vehicles (${vehicles.length})` },
    { id: 'alerts', label: `Alerts (${openAlertsCount})` },
    { id: 'agents', label: `Agents (${agentRuns.length})` },
    { id: 'insights', label: `Insights (${manufacturingReports.length})` },
  ];

  const alertFilterOptions: { id: AlertFilter; label: string }[] = [
    { id: 'all', label: 'All Open' },
    { id: 'critical', label: 'Urgent' },
    { id: 'warning', label: 'Warnings' },
    { id: 'info', label: 'Updates' },
    { id: 'done', label: 'Marked Done' },
  ];

  const showOverviewBlock = section === 'overview';
  const showVehiclesBlock = section === 'overview' || section === 'vehicles';
  const showAlertsBlock = section === 'overview' || section === 'alerts';
  const showAgentsBlock = section === 'agents' || section === 'overview';
  const showInsightsBlock = section === 'insights' || section === 'overview';

  return (
    <DashboardLayout>
      <div className="space-y-7">
        {/* Friendly Summary Banner + Flexible Section Switcher */}
        <div className="bg-bg-surface p-5 md:p-6 rounded-card border border-border-subtle flex flex-col gap-4">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-accent-primary">
                <ShieldCheck className="w-4 h-4" />
                Live Summary • Updated {new Date(updatedAt).toLocaleTimeString()}
                {mlInfo && (
                  <span className="px-2 py-0.5 rounded-pill bg-bg-primary border border-border-subtle text-text-secondary text-[10px]">
                    Model {mlInfo.modelVersion} • {mlInfo.datasetSource === 'synthetic_physics_based' ? 'Synthetic Physics Data' : mlInfo.datasetSource}
                  </span>
                )}
              </div>
              <h1 className="text-xl md:text-2xl font-bold text-text-primary">
                {urgentVehicle
                  ? `${urgentVehicle.name} (${urgentVehicle.licensePlate}) needs a checkup soon.`
                  : 'All tracked cars are running smoothly right now.'}
              </h1>
              <p className="text-sm text-text-secondary">
                {getPlainFleetSummary(fleetStats.fleetHealthScore)}{' '}
                {openAlertsCount > 0
                  ? `${openAlertsCount} alert${openAlertsCount > 1 ? 's are' : ' is'} waiting to be reviewed.`
                  : 'No open alerts right now.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (!ensureAuth()) return;
                  setActionError(null);
                  setIsTelemetryOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-pill bg-accent-primary text-bg-primary text-sm font-bold hover:bg-opacity-90 transition-opacity"
              >
                <Activity className="w-4 h-4" />
                Send Sensor Reading
              </button>
              {urgentVehicle && (
                <button
                  type="button"
                  onClick={() => setSelectedVehicle(urgentVehicle)}
                  className="px-4 py-2.5 rounded-pill bg-bg-primary border border-border-subtle text-text-primary text-sm font-bold hover:border-accent-primary transition-colors"
                >
                  Check {urgentVehicle.licensePlate}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap bg-bg-primary p-1 rounded-pill border border-border-subtle gap-1 self-start">
            {sectionTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`px-3.5 py-1.5 rounded-pill text-xs font-bold transition-colors ${
                  section === tab.id
                    ? 'bg-accent-primary text-bg-primary'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {actionError && (
          <div className="p-3 rounded-lg bg-status-critical/10 border border-status-critical/30 text-status-critical text-sm font-semibold flex items-center justify-between">
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} className="text-xs underline">Dismiss</button>
          </div>
        )}

        {q && (
          <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-bg-surface border border-border-subtle text-sm">
            <span className="text-text-secondary">
              Filtering results for <strong className="text-text-primary">&ldquo;{searchQuery}&rdquo;</strong>
            </span>
            <button type="button" onClick={() => setSearchQuery('')} className="text-accent-primary font-bold text-xs hover:underline">
              Clear search
            </button>
          </div>
        )}

        {/* Top Section: Overall Health & Real ML Metrics */}
        {showOverviewBlock && (
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="flex-shrink-0 flex flex-col items-center justify-center p-6 bg-bg-surface rounded-card border border-border-subtle w-full lg:w-72">
              <h3 className="text-text-secondary text-sm font-semibold uppercase tracking-wider mb-5 w-full text-center">
                Overall Fleet Health
              </h3>
              <HealthScoreGauge score={fleetStats.fleetHealthScore} size={175} />
              <p className="text-xs text-text-secondary text-center mt-4">
                {getPlainFleetSummary(fleetStats.fleetHealthScore)}
              </p>
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard
                title="Total Vehicles"
                value={fleetStats.totalVehicles}
                icon={Car}
                trend={`${fleetStats.totalReadings} readings`}
                trendUp={true}
                helper="Vehicles stored in SQLite with real sensor telemetry history."
              />
              <StatCard
                title="Need Urgent Help"
                value={fleetStats.criticalCount}
                icon={AlertTriangle}
                trend={fleetStats.criticalCount > 0 ? 'Check soon' : 'All good'}
                trendUp={fleetStats.criticalCount === 0}
                helper="Predicted Critical by the trained RandomForest ML model."
              />
              <StatCard
                title="Model Test Accuracy"
                value={fleetStats.aiAccuracy > 0 ? `${fleetStats.aiAccuracy}%` : 'N/A'}
                icon={Brain}
                trend={mlInfo ? `F1 ${mlInfo.statusMacroF1}` : 'No model'}
                trendUp={fleetStats.aiAccuracy >= 85}
                helper={
                  mlInfo?.datasetSource === 'synthetic_physics_based'
                    ? 'Measured on synthetic physics-based test split (not field OEM data).'
                    : 'Measured on held-out test set.'
                }
              />
            </div>
          </div>
        )}

        {/* Live Tracked Vehicles Section */}
        {showVehiclesBlock && (
          <div className="space-y-4">
            <h3 className="text-text-primary text-lg font-bold">Tracked Vehicles</h3>
            {filteredVehicles.length === 0 ? (
              <div className="bg-bg-surface p-6 rounded-card border border-border-subtle text-center text-sm text-text-secondary">
                No vehicles match &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredVehicles.map((vehicle) => (
                  <div key={vehicle.id} className="space-y-2">
                    <VehicleCard
                      name={vehicle.name}
                      licensePlate={vehicle.licensePlate}
                      status={vehicle.status}
                      bay={vehicle.bay}
                      onClick={() => setSelectedVehicle(vehicle)}
                    />
                    <div className="px-2 flex items-center justify-between text-xs text-text-secondary">
                      <span>Health: <strong className="text-text-primary">{vehicle.healthScore}%</strong></span>
                      <span>
                        {vehicle.latestPrediction
                          ? `ML: ${vehicle.latestPrediction.confidence}% sure`
                          : 'Awaiting reading'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Smart Checkup & Filterable Alerts */}
        {showAlertsBlock && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {showOverviewBlock && (
              <div className="lg:col-span-1">
                <AIInsightCard
                  title={aiInsight.title}
                  confidence={aiInsight.confidence}
                  description={aiInsight.description}
                  rootCause={aiInsight.rootCause}
                  onInvestigate={() => setIsInsightOpen(true)}
                />
              </div>
            )}

            <div className={`${showOverviewBlock ? 'lg:col-span-2' : 'lg:col-span-3'} flex flex-col`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-text-primary font-bold text-lg">Alerts &amp; Warnings</h3>
                  <p className="text-xs text-text-secondary">Filter by urgency or review completed items.</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {alertFilterOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setAlertFilter(option.id)}
                      className={`px-3 py-1 rounded-pill text-xs font-bold border transition-colors ${
                        alertFilter === option.id
                          ? 'bg-accent-primary text-bg-primary border-accent-primary'
                          : 'bg-bg-surface text-text-secondary border-border-subtle hover:text-text-primary'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 flex-1">
                {filteredAlerts.length === 0 ? (
                  <div className="bg-bg-surface p-6 rounded-card border border-border-subtle text-center text-sm text-text-secondary">
                    {alertFilter === 'done'
                      ? 'No alerts have been marked done yet.'
                      : 'Nothing urgent here — everything looks calm.'}
                  </div>
                ) : (
                  filteredAlerts.map((alert) => (
                    <AlertCard
                      key={alert.id}
                      title={alert.title}
                      subtitle={alert.subtitle}
                      icon={AlertTriangle}
                      iconColorClass={
                        alert.severity === 'critical'
                          ? 'text-status-critical'
                          : alert.severity === 'warning'
                          ? 'text-status-warning'
                          : 'text-status-info'
                      }
                      onClick={() => setSelectedAlert(alert)}
                    />
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Flexible Charts Section */}
        {showOverviewBlock && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-text-primary font-bold text-lg">Health &amp; Problem Charts</h3>
                <p className="text-xs text-text-secondary">Computed directly from persisted SQLite ML predictions and faults.</p>
              </div>
              <div className="flex bg-bg-surface p-1 rounded-pill border border-border-subtle gap-1 self-start">
                {(
                  [
                    { id: 'both', label: 'Both' },
                    { id: 'trend', label: 'Health Trend' },
                    { id: 'problems', label: 'Common Problems' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setChartView(mode.id)}
                    className={`px-3 py-1 rounded-pill text-xs font-bold transition-colors ${
                      chartView === mode.id
                        ? 'bg-accent-primary text-bg-primary'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`grid grid-cols-1 ${chartView === 'both' ? 'md:grid-cols-2' : ''} gap-6`}>
              {(chartView === 'both' || chartView === 'trend') && (
                <ChartCard title="ML Health Prediction History">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={healthTrend} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                      <XAxis dataKey="day" stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} domain={[0, 100]} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', borderRadius: '8px' }}
                        itemStyle={{ color: 'var(--text-primary)' }}
                      />
                      <Line type="monotone" dataKey="score" stroke="var(--accent-primary)" strokeWidth={3} dot={{ r: 4, fill: 'var(--bg-surface)', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </ChartCard>
              )}

              {(chartView === 'both' || chartView === 'problems') && (
                <ChartCard title="Detected Problem Categories">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={faultCategories} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                      <XAxis dataKey="name" stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                      <RechartsTooltip
                        contentStyle={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', borderRadius: '8px' }}
                        cursor={{ fill: 'var(--bg-surface-hover)' }}
                      />
                      <Bar dataKey="value" fill="var(--accent-primary-dim)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartCard>
              )}
            </div>
          </div>
        )}

        {/* Multi-Agent Execution Trace */}
        {showAgentsBlock && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-accent-primary" />
              <h3 className="text-text-primary font-bold text-lg">Multi-Agent Workflow Runs</h3>
            </div>
            <div className="space-y-3">
              {agentRuns.slice(0, section === 'agents' ? 12 : 3).map((run) => (
                <div key={run.id} className="bg-bg-surface p-4 rounded-card border border-border-subtle space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-text-primary">{run.summary}</p>
                    <span className="text-[11px] text-text-secondary">
                      {run.triggerType} • {run.durationMs}ms • {new Date(run.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2">
                    {run.steps.map((step, i) => (
                      <div
                        key={`${run.id}-${i}`}
                        className="bg-bg-primary p-2.5 rounded-lg border border-border-subtle text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-text-primary truncate">{step.agent}</span>
                          <span
                            className={`text-[10px] font-bold uppercase ${
                              step.status === 'ok'
                                ? 'text-status-healthy'
                                : step.status === 'error'
                                ? 'text-status-critical'
                                : 'text-text-secondary'
                            }`}
                          >
                            {step.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-text-secondary line-clamp-2">{step.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Manufacturing Insights & Customer Feedback Summary */}
        {showInsightsBlock && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Factory className="w-5 h-5 text-accent-primary" />
                <h3 className="text-text-primary font-bold text-lg">Manufacturing Insights</h3>
              </div>
              <button
                type="button"
                disabled={isGeneratingReport}
                onClick={() => void handleGenerateReport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-pill bg-accent-primary text-bg-primary text-xs font-bold hover:bg-opacity-90 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingReport ? 'animate-spin' : ''}`} />
                {isGeneratingReport ? 'Generating...' : 'Generate Report'}
              </button>
            </div>

            {manufacturingReports.length === 0 ? (
              <div className="bg-bg-surface p-6 rounded-card border border-border-subtle text-sm text-text-secondary text-center">
                No manufacturing reports yet. Click &ldquo;Generate Report&rdquo; to analyze fleet defects.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {manufacturingReports.slice(0, section === 'insights' ? 10 : 2).map((report) => (
                  <div key={report.id} className="bg-bg-surface p-5 rounded-card border border-border-subtle space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-bold text-text-primary text-sm">{report.title}</h4>
                      <StatusBadge
                        status={
                          report.severity === 'critical'
                            ? 'critical'
                            : report.severity === 'high' || report.severity === 'medium'
                            ? 'warning'
                            : 'healthy'
                        }
                      />
                    </div>
                    <p className="text-xs text-text-secondary">{report.recommendation}</p>
                    <p className="text-[11px] text-text-secondary">
                      Affected vehicles: <strong className="text-text-primary">{report.affectedCount}</strong> •{' '}
                      {new Date(report.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {feedback.length > 0 && (
              <div className="bg-bg-surface rounded-card border border-border-subtle p-5 space-y-3">
                <h4 className="text-sm font-bold text-text-primary">Recent Customer Feedback ({feedback.length})</h4>
                <div className="space-y-2">
                  {feedback.slice(0, 4).map((fb) => (
                    <div key={fb.id} className="bg-bg-primary p-3 rounded-lg border border-border-subtle flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-text-primary">{fb.summary}</p>
                        {fb.comment && <p className="text-xs text-text-secondary mt-0.5">&ldquo;{fb.comment}&rdquo;</p>}
                      </div>
                      <StatusBadge
                        status={fb.sentiment === 'positive' ? 'healthy' : fb.sentiment === 'negative' ? 'critical' : 'info'}
                        label={fb.sentiment}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Recent Activity */}
        {showOverviewBlock && (
          <div>
            <h3 className="text-text-primary font-bold text-lg mb-3">Recent Updates</h3>
            <div className="bg-bg-surface rounded-card border border-border-subtle overflow-hidden">
              {recentActivity.slice(0, 8).map((activity, index, arr) => {
                const { icon: Icon, color } = getActivityVisual(activity.type);
                return (
                  <div key={activity.id} className={`flex items-start gap-4 p-4 ${index !== arr.length - 1 ? 'border-b border-border-subtle' : ''}`}>
                    <Icon className={`w-5 h-5 mt-0.5 ${color}`} />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-text-primary">{activity.text}</p>
                      <p className="text-xs text-text-secondary mt-1">
                        {activity.agent ? `${activity.agent} • ` : ''}{activity.time}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Send Sensor Reading Modal */}
      <Modal
        isOpen={isTelemetryOpen}
        onClose={() => setIsTelemetryOpen(false)}
        title="Send Live Sensor Reading"
      >
        <form onSubmit={(e) => void handleSubmitTelemetry(e)} className="space-y-4">
          <p className="text-xs text-text-secondary">
            Runs through the real Python scikit-learn ML worker and triggers the Master Agent workflow (all 6 agents).
          </p>

          <div>
            <label className="block text-text-secondary text-xs font-bold uppercase tracking-wider mb-1">Vehicle</label>
            <select
              value={telemetryVehicleId}
              onChange={(e) => setTelemetryVehicleId(e.target.value)}
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-3 py-2.5 text-sm text-text-primary"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.licensePlate})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {Object.entries(SENSOR_PRESETS).map(([label, preset]) => (
              <button
                key={label}
                type="button"
                onClick={() => setSensorForm(preset)}
                className="px-2.5 py-1 rounded-pill text-[11px] font-bold bg-bg-primary border border-border-subtle text-text-secondary hover:text-text-primary hover:border-accent-primary"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ['temperature_c', 'Temp (°C)'],
                ['vibration_mms', 'Vibration (mm/s)'],
                ['rpm', 'RPM'],
                ['pressure_bar', 'Pressure (bar)'],
                ['voltage_v', 'Voltage (V)'],
                ['coolant_flow_lpm', 'Coolant (L/min)'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-text-secondary text-[11px] font-bold mb-1">{label}</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={sensorForm[key]}
                  onChange={(e) => setSensorForm({ ...sensorForm, [key]: Number(e.target.value) })}
                  className="w-full bg-bg-primary border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary"
                />
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={isRunningCheck}
            className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 disabled:opacity-50"
          >
            {isRunningCheck ? 'Running ML + Agents...' : 'Analyze with ML & Agents'}
          </button>
        </form>
      </Modal>

      {/* Smart Checkup Detail Modal */}
      <Modal isOpen={isInsightOpen} onClose={() => setIsInsightOpen(false)} title="Smart Checkup Details">
        <div className="space-y-4">
          <div className="bg-bg-primary p-4 rounded-lg border border-border-subtle space-y-2">
            <h4 className="text-text-primary font-bold">{aiInsight.title}</h4>
            <p className="text-status-critical font-semibold text-sm">Likely reason: {aiInsight.rootCause}</p>
            <p className="text-xs text-text-secondary">{aiInsight.description}</p>
            <ul className="text-xs text-text-secondary list-disc pl-5 space-y-1 pt-2">
              <li>Vehicle: {aiInsight.vehicleName} ({aiInsight.licensePlate})</li>
              <li>Model: {aiInsight.modelVersion} ({aiInsight.datasetSource})</li>
              <li>Confidence: {aiInsight.confidence}%</li>
            </ul>
          </div>
          {insightVehicle && (
            <button
              type="button"
              disabled={isRunningCheck}
              onClick={() => void handleRunVehicleCheck(insightVehicle.id)}
              className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isRunningCheck ? 'animate-spin' : ''}`} />
              {isRunningCheck ? 'Checking Vehicle...' : 'Re-run ML Checkup'}
            </button>
          )}
        </div>
      </Modal>

      {/* Vehicle Detail Modal */}
      <Modal
        isOpen={Boolean(activeVehicleModalData)}
        onClose={() => setSelectedVehicle(null)}
        title={activeVehicleModalData?.name || 'Vehicle Details'}
      >
        {activeVehicleModalData && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-text-secondary">
                License Plate: <strong className="text-text-primary">{activeVehicleModalData.licensePlate}</strong>
                {activeVehicleModalData.bay && ` • Bay ${activeVehicleModalData.bay}`}
              </p>
              <StatusBadge status={activeVehicleModalData.status} />
            </div>

            <div className="bg-bg-primary p-4 rounded-lg border border-border-subtle space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">Health Score</span>
                <span className="text-2xl font-bold tabular-nums text-text-primary">{activeVehicleModalData.healthScore}%</span>
              </div>
              <p className="text-xs text-text-secondary">{getFriendlyVehicleNote(activeVehicleModalData)}</p>
            </div>

            {activeVehicleModalData.latestReading && (
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="bg-bg-primary p-2.5 rounded-lg border border-border-subtle">
                  <span className="text-text-secondary block">Temp</span>
                  <strong className="text-text-primary">{activeVehicleModalData.latestReading.temperature_c}°C</strong>
                </div>
                <div className="bg-bg-primary p-2.5 rounded-lg border border-border-subtle">
                  <span className="text-text-secondary block">Vibration</span>
                  <strong className="text-text-primary">{activeVehicleModalData.latestReading.vibration_mms} mm/s</strong>
                </div>
                <div className="bg-bg-primary p-2.5 rounded-lg border border-border-subtle">
                  <span className="text-text-secondary block">Voltage</span>
                  <strong className="text-text-primary">{activeVehicleModalData.latestReading.voltage_v} V</strong>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={isRunningCheck}
              onClick={() => void handleRunVehicleCheck(activeVehicleModalData.id)}
              className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isRunningCheck ? 'animate-spin' : ''}`} />
              {isRunningCheck ? 'Checking...' : 'Run ML Health Check'}
            </button>
          </div>
        )}
      </Modal>

      {/* Alert Detail Modal */}
      <Modal isOpen={Boolean(selectedAlert)} onClose={() => setSelectedAlert(null)} title="Alert Details">
        {selectedAlert && (
          <div className="space-y-4">
            <h4 className="text-text-primary font-bold">{selectedAlert.title}</h4>
            <p className="text-text-secondary text-sm">{selectedAlert.subtitle}</p>
            {!selectedAlert.acknowledged ? (
              <button
                type="button"
                onClick={() => void handleAcknowledge(selectedAlert.id)}
                className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90"
              >
                Mark as Done
              </button>
            ) : (
              <p className="text-sm text-status-healthy font-semibold">Already marked done.</p>
            )}
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
};

export default OemDashboard;
