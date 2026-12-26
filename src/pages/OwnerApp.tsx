import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  LogIn,
  Menu,
  RefreshCw,
  ShieldCheck,
  Star,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { MobileLayout } from '../layouts/MobileLayout';
import type { OwnerTab } from '../components/MobileBottomNav';
import { HealthScoreGauge } from '../components/HealthScoreGauge';
import { VoiceAssistant, type OwnerAssistantAction } from '../components/VoiceAssistant';
import { Modal } from '../components/Modal';
import { RealtimeFallback } from '../components/RealtimeFallback';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { useRealtime } from '../context/useRealtime';
import { useAuth } from '../context/useAuth';
import { StatusBadge } from '../components/StatusBadge';
import { mapSeverityToStatus } from '../utils/severity';

function getFriendlyStatusText(score: number): string {
  if (score >= 80) return 'Everything looks good. Safe to drive.';
  if (score >= 45) return 'A few checks recommended soon.';
  return 'Needs attention soon. Book a checkup.';
}

export const OwnerApp: React.FC = () => {
  const navigate = useNavigate();
  const {
    snapshot,
    connectionStatus,
    createAppointment,
    runDiagnostics,
    submitFeedback,
    markNotificationRead,
    refresh,
  } = useRealtime();
  const { user, openAuthModal } = useAuth();

  const [activeTab, setActiveTab] = useState<OwnerTab>('home');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [bookingDate, setBookingDate] = useState('');
  const [isBooked, setIsBooked] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [isFaultDetailOpen, setIsFaultDetailOpen] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState<string | null>(null);

  // Feedback form state
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState<string | null>(null);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  if (!snapshot || snapshot.vehicles.length === 0) {
    return (
      <MobileLayout
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isDrawerOpen={isDrawerOpen}
        onCloseDrawer={() => setIsDrawerOpen(false)}
      >
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-secondary hover:text-text-primary transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-surface transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
          <RealtimeFallback />
        </div>
      </MobileLayout>
    );
  }

  const myVehicle =
    snapshot.vehicles.find((v) => v.id === selectedVehicleId) || snapshot.vehicles[0];
  const activeFault = myVehicle.faults[0];
  const isLive = connectionStatus === 'connected';
  const availableTechCount = snapshot.technicians.filter((t) => t.status === 'available').length;
  const myAppointments = snapshot.appointments.filter(
    (a) => a.vehicleId === myVehicle.id || a.vehicle.toLowerCase() === myVehicle.name.toLowerCase()
  );
  const vehicleNotifications = snapshot.notifications.filter(
    (n) => !n.vehicleId || n.vehicleId === myVehicle.id
  );
  const unreadNotifications = vehicleNotifications.filter((n) => !n.read).length;

  const ensureAuth = () => {
    if (!user) {
      openAuthModal();
      return false;
    }
    return true;
  };

  const handleRunHealthCheck = async (): Promise<string> => {
    if (!ensureAuth()) return 'Please sign in to run a live ML checkup.';
    setIsChecking(true);
    setCheckMessage(null);
    try {
      await runDiagnostics(myVehicle.id);
      const message = `ML checkup complete for ${myVehicle.name}. Updated live from SQLite.`;
      setCheckMessage(message);
      return message;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run health check right now.';
      setCheckMessage(msg);
      return msg;
    } finally {
      setIsChecking(false);
    }
  };

  const handleAssistantAction = async (action: OwnerAssistantAction): Promise<string | void> => {
    switch (action) {
      case 'open-booking':
        setBookingError(null);
        setIsBookingModalOpen(true);
        return;
      case 'run-diagnostics':
        return handleRunHealthCheck();
      case 'tab-home':
        setActiveTab('home');
        return;
      case 'tab-vehicle':
        setActiveTab('vehicle');
        return;
      case 'tab-service':
        setActiveTab('service');
        return;
      case 'tab-profile':
        setActiveTab('profile');
        return;
    }
  };

  const handleBookService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureAuth()) return;
    if (!bookingDate) return;

    const formattedTime = new Date(bookingDate).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    try {
      await createAppointment({
        time: formattedTime,
        vehicle: myVehicle.name,
        vehicleId: myVehicle.id,
        serviceType: activeFault?.title || 'General Checkup',
        scheduledFor: new Date(bookingDate).toISOString(),
      });
      setBookingError(null);
      setIsBooked(true);
      setTimeout(() => {
        setIsBooked(false);
        setIsBookingModalOpen(false);
        setBookingDate('');
      }, 1400);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to schedule service');
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureAuth()) return;
    try {
      await submitFeedback({
        rating,
        comment: feedbackComment,
        vehicleId: myVehicle.id,
      });
      setFeedbackComment('');
      setFeedbackStatus('Thanks! Feedback analyzed and saved.');
    } catch (err) {
      setFeedbackStatus(err instanceof Error ? err.message : 'Failed to save feedback.');
    }
  };

  return (
    <MobileLayout
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isDrawerOpen={isDrawerOpen}
      onCloseDrawer={() => setIsDrawerOpen(false)}
    >
      <div className="p-6 space-y-6">
        {/* Shared Mobile Top Bar with Back Button */}
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-pill bg-bg-surface border border-border-subtle text-xs font-bold text-text-secondary hover:text-text-primary hover:border-accent-primary/40 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <div className="flex items-center gap-2">
            <ConnectionBadge status={connectionStatus} className="text-[10px] py-0.5 px-2" />
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-lg bg-bg-surface border border-border-subtle text-text-secondary hover:text-text-primary"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* HOME TAB */}
        {activeTab === 'home' && (
          <div className="space-y-6">
            <div className="flex justify-between items-start">
              <div>
                <div className="text-[10px] font-bold text-text-secondary uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <div className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-status-healthy animate-pulse' : 'bg-status-warning'}`} />
                  {myVehicle.name} ({myVehicle.licensePlate})
                </div>
                <h1 className="text-3xl font-bold text-text-primary leading-tight">My Car<br />Health</h1>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="relative w-12 h-12 rounded-full bg-bg-surface border-2 border-border-subtle overflow-hidden flex-shrink-0"
              >
                <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=Alex" alt="Owner" className="w-full h-full object-cover" />
                {unreadNotifications > 0 && (
                  <span className="absolute top-0 right-0 w-3.5 h-3.5 rounded-full bg-status-critical border-2 border-bg-primary" />
                )}
              </button>
            </div>

            <div className="flex flex-col items-center justify-center py-2">
              <HealthScoreGauge score={myVehicle.healthScore} size={210} />
              <p className="text-text-secondary text-sm text-center mt-3 max-w-[260px]">
                {getFriendlyStatusText(myVehicle.healthScore)}
              </p>
            </div>

            {activeFault ? (
              <div
                onClick={() => setIsFaultDetailOpen(true)}
                className="bg-bg-surface p-5 rounded-card border-l-4 border-l-status-critical border-y border-r border-y-border-subtle border-r-border-subtle cursor-pointer hover:bg-bg-surface-hover transition-colors"
              >
                <div className="flex items-start gap-3 mb-3">
                  <AlertTriangle className="w-6 h-6 text-status-critical flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-text-primary font-bold text-base leading-tight">{activeFault.title}</h3>
                    <p className="text-text-secondary text-sm mt-1">{activeFault.description}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-3">
                  <StatusBadge status={mapSeverityToStatus(activeFault.severity)} />
                  <span className="text-[11px] font-semibold text-text-secondary">Tap for details &rarr;</span>
                </div>
              </div>
            ) : (
              <div className="bg-bg-surface p-4 rounded-card border border-border-subtle flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-status-healthy flex-shrink-0" />
                <div>
                  <h3 className="text-text-primary font-bold text-sm">No Issues Found</h3>
                  <p className="text-text-secondary text-xs mt-0.5">ML telemetry looks healthy.</p>
                </div>
              </div>
            )}

            <VoiceAssistant
              vehicle={myVehicle}
              voiceEnabled={voiceEnabled}
              onToggleVoice={() => setVoiceEnabled((prev) => !prev)}
              onAction={handleAssistantAction}
            />

            <button
              type="button"
              onClick={() => {
                setBookingError(null);
                setIsBookingModalOpen(true);
              }}
              className="w-full bg-accent-primary text-bg-primary font-bold py-4 rounded-pill hover:bg-opacity-90 transition-opacity flex items-center justify-center gap-2 text-lg shadow-[0_0_20px_rgba(52,226,122,0.2)]"
            >
              Book Service Now
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* VEHICLE TAB */}
        {activeTab === 'vehicle' && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold text-text-primary">My Vehicle</h1>
              <p className="text-text-secondary text-sm mt-1">Live sensor readings and ML health status.</p>
            </div>

            <div className="space-y-2">
              {snapshot.vehicles.map((vehicle) => {
                const selected = vehicle.id === myVehicle.id;
                return (
                  <button
                    key={vehicle.id}
                    type="button"
                    onClick={() => {
                      setSelectedVehicleId(vehicle.id);
                      setCheckMessage(null);
                    }}
                    className={`w-full text-left p-3.5 rounded-card border flex items-center justify-between transition-colors ${
                      selected
                        ? 'bg-bg-surface border-accent-primary'
                        : 'bg-bg-surface/60 border-border-subtle hover:bg-bg-surface-hover'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Car className={`w-5 h-5 ${selected ? 'text-accent-primary' : 'text-text-secondary'}`} />
                      <div>
                        <p className="text-sm font-bold text-text-primary">{vehicle.name}</p>
                        <p className="text-xs text-text-secondary">{vehicle.licensePlate}</p>
                      </div>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-text-primary">{vehicle.healthScore}%</span>
                  </button>
                );
              })}
            </div>

            {myVehicle.latestReading && (
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  ['Temperature', `${myVehicle.latestReading.temperature_c} °C`],
                  ['Vibration', `${myVehicle.latestReading.vibration_mms} mm/s`],
                  ['RPM', `${myVehicle.latestReading.rpm}`],
                  ['Pressure', `${myVehicle.latestReading.pressure_bar} bar`],
                  ['Voltage', `${myVehicle.latestReading.voltage_v} V`],
                  ['Coolant', `${myVehicle.latestReading.coolant_flow_lpm} L/min`],
                ].map(([label, value]) => (
                  <div key={label} className="bg-bg-surface p-3 rounded-lg border border-border-subtle">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-text-secondary block">{label}</span>
                    <strong className="text-sm text-text-primary">{value}</strong>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleRunHealthCheck()}
              disabled={isChecking}
              className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill hover:bg-opacity-90 flex items-center justify-center gap-2 text-sm disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
              {isChecking ? 'Running ML Check...' : 'Run Health Check'}
            </button>

            {checkMessage && (
              <p className="text-xs text-accent-primary font-semibold text-center">{checkMessage}</p>
            )}

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                Issues ({myVehicle.faults.length})
              </p>
              {myVehicle.faults.length === 0 ? (
                <div className="bg-bg-surface p-4 rounded-card border border-border-subtle flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-status-healthy" />
                  <p className="text-sm text-text-secondary">All systems look healthy right now.</p>
                </div>
              ) : (
                myVehicle.faults.map((fault) => (
                  <div key={fault.id} className="bg-bg-surface p-4 rounded-card border border-border-subtle space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-text-primary">{fault.title}</h3>
                      <StatusBadge status={mapSeverityToStatus(fault.severity)} />
                    </div>
                    <p className="text-xs text-text-secondary">{fault.rootCause}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* SERVICE TAB (Appointments + Feedback Agent Form) */}
        {activeTab === 'service' && (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-text-primary">Service</h1>
                <p className="text-text-secondary text-sm mt-1">
                  {availableTechCount > 0
                    ? `${availableTechCount} mechanic${availableTechCount > 1 ? 's' : ''} ready.`
                    : 'All mechanics are currently busy.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBookingError(null);
                  setIsBookingModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-pill bg-accent-primary text-bg-primary text-xs font-bold"
              >
                + Book
              </button>
            </div>

            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                For {myVehicle.name} ({myAppointments.length})
              </p>
              {myAppointments.length === 0 ? (
                <div className="bg-bg-surface p-5 rounded-card border border-border-subtle text-center space-y-2">
                  <Calendar className="w-6 h-6 text-text-secondary mx-auto" />
                  <p className="text-sm text-text-secondary">No service booked yet.</p>
                </div>
              ) : (
                myAppointments.map((apt) => (
                  <div key={apt.id} className="bg-bg-surface p-4 rounded-card border border-accent-primary/30 space-y-1">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-text-primary">{apt.serviceType}</h3>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-primary">
                        <Clock className="w-3.5 h-3.5" />
                        {apt.time}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary">
                      {apt.status} {apt.createdByAgent ? '• Auto-scheduled by Agent' : ''}
                    </p>
                  </div>
                ))
              )}
            </div>

            {/* Feedback Agent Form */}
            <form onSubmit={(e) => void handleFeedbackSubmit(e)} className="bg-bg-surface p-4 rounded-card border border-border-subtle space-y-3">
              <p className="text-sm font-bold text-text-primary">Share Service Feedback</p>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1"
                    aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                  >
                    <Star
                      className={`w-5 h-5 ${star <= rating ? 'text-status-warning fill-current' : 'text-text-secondary'}`}
                    />
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="How was your experience?"
                className="w-full bg-bg-primary border border-border-subtle rounded-lg px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-accent-primary"
              />
              <button type="submit" className="w-full bg-accent-primary text-bg-primary font-bold py-2.5 rounded-pill text-xs">
                Submit Feedback
              </button>
              {feedbackStatus && <p className="text-xs text-accent-primary font-semibold">{feedbackStatus}</p>}
            </form>
          </div>
        )}

        {/* PROFILE TAB (Auth, Notifications, Settings & View Switches) */}
        {activeTab === 'profile' && (
          <div className="space-y-5">
            <div className="bg-bg-surface p-4 rounded-card border border-border-subtle flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-bg-primary border-2 border-accent-primary/40 overflow-hidden flex-shrink-0">
                  <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=Alex" alt="Owner" className="w-full h-full object-cover" />
                </div>
                <div>
                  <h1 className="text-base font-bold text-text-primary">{user ? user.name : 'Guest Mode'}</h1>
                  <p className="text-xs text-text-secondary">
                    {user ? `${user.role.toUpperCase()} • ${user.email}` : 'Sign in to book & save feedback'}
                  </p>
                </div>
              </div>
              {!user && (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-pill bg-accent-primary text-bg-primary text-xs font-bold"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign In
                </button>
              )}
            </div>

            {/* Notifications from Customer Engagement Agent */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                <Bell className="w-3.5 h-3.5" />
                Notifications ({unreadNotifications} unread)
              </div>
              {vehicleNotifications.length === 0 ? (
                <div className="bg-bg-surface p-4 rounded-card border border-border-subtle text-xs text-text-secondary">
                  No notifications yet.
                </div>
              ) : (
                vehicleNotifications.slice(0, 4).map((ntf) => (
                  <div
                    key={ntf.id}
                    onClick={() => {
                      if (!ntf.read && ensureAuth()) {
                        void markNotificationRead(ntf.id);
                      }
                    }}
                    className={`bg-bg-surface p-3.5 rounded-card border space-y-1 cursor-pointer ${
                      ntf.read ? 'border-border-subtle opacity-70' : 'border-accent-primary/40'
                    }`}
                  >
                    <p className="text-xs font-bold text-text-primary">{ntf.title}</p>
                    <p className="text-[11px] text-text-secondary">{ntf.message}</p>
                  </div>
                ))
              )}
            </div>

            <div className="bg-bg-surface rounded-card border border-border-subtle overflow-hidden divide-y divide-border-subtle">
              <button
                type="button"
                onClick={() => setVoiceEnabled((prev) => !prev)}
                className="w-full p-4 flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-3">
                  {voiceEnabled ? <Volume2 className="w-5 h-5 text-accent-primary" /> : <VolumeX className="w-5 h-5 text-text-secondary" />}
                  <span className="text-sm font-semibold text-text-primary">Spoken Voice Replies</span>
                </div>
                <span className={`text-xs font-bold ${voiceEnabled ? 'text-status-healthy' : 'text-text-secondary'}`}>
                  {voiceEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void refresh()}
                className="w-full p-4 flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-3">
                  <RefreshCw className="w-5 h-5 text-text-secondary" />
                  <span className="text-sm font-semibold text-text-primary">Refresh Live Data</span>
                </div>
                <ConnectionBadge status={connectionStatus} className="text-[10px] py-0.5 px-2" />
              </button>
            </div>

            <div className="space-y-2">
              <Link
                to="/oem"
                className="bg-bg-surface p-3.5 rounded-card border border-border-subtle flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <LayoutDashboard className="w-4 h-4 text-accent-primary" />
                  <span className="text-sm font-bold text-text-primary">OEM Dashboard</span>
                </div>
                <ArrowRight className="w-4 h-4 text-text-secondary" />
              </Link>
              <Link
                to="/service"
                className="bg-bg-surface p-3.5 rounded-card border border-border-subtle flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <Wrench className="w-4 h-4 text-accent-primary" />
                  <span className="text-sm font-bold text-text-primary">Service Center</span>
                </div>
                <ArrowRight className="w-4 h-4 text-text-secondary" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Booking Modal */}
      <Modal isOpen={isBookingModalOpen} onClose={() => setIsBookingModalOpen(false)} title="Schedule Service">
        {isBooked ? (
          <div className="text-center py-8">
            <h3 className="text-xl font-bold text-text-primary mb-2">Service Confirmed</h3>
            <p className="text-text-secondary">Saved to database and sent to Service Center.</p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleBookService(e)} className="space-y-4">
            <p className="text-sm text-text-secondary">
              Booking for <strong>{myVehicle.name} ({myVehicle.licensePlate})</strong>.
            </p>
            {bookingError && <p className="text-status-critical text-sm font-semibold">{bookingError}</p>}
            <input
              type="datetime-local"
              value={bookingDate}
              onChange={(e) => setBookingDate(e.target.value)}
              className="w-full bg-bg-primary border border-border-subtle rounded-lg px-4 py-3 text-text-primary focus:outline-none focus:border-accent-primary"
              required
            />
            <button type="submit" className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill">
              Confirm Booking
            </button>
          </form>
        )}
      </Modal>

      {/* Fault Detail Modal */}
      <Modal isOpen={isFaultDetailOpen} onClose={() => setIsFaultDetailOpen(false)} title="Issue Details">
        {activeFault && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-text-primary">{activeFault.title}</h3>
            <StatusBadge status={mapSeverityToStatus(activeFault.severity)} />
            <p className="text-text-secondary text-sm">{activeFault.description}</p>
            <p className="text-xs text-text-secondary">Likely cause: {activeFault.rootCause}</p>
            <button
              type="button"
              onClick={() => {
                setIsFaultDetailOpen(false);
                setIsBookingModalOpen(true);
              }}
              className="w-full bg-accent-primary text-bg-primary font-bold py-3 rounded-pill"
            >
              Book Service for This Issue
            </button>
          </div>
        )}
      </Modal>
    </MobileLayout>
  );
};

export default OwnerApp;
