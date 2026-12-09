import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ApiService,
  type AdminOverview,
  type AdminUserItem,
  type AiMetricsResponse,
  type ApiIssue,
  type ApiReservation,
  type ApiRoomSummary,
  type SystemLogItem,
} from '../apiService.js';
import InlineNotice from './InlineNotice';

type StaffTab = 'reservations' | 'issues' | 'rooms' | 'users' | 'logs';

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

const formatFloor = (floor: number) => (floor === 0 ? 'Parter (0)' : `Piętro ${floor}`);

export default function ReceptionView({ role }: { role: 'portiernia' | 'admin' }) {
  const isAdmin = role === 'admin';
  const [activeTab, setActiveTab] = useState<StaffTab>('reservations');
  const [currentTime, setCurrentTime] = useState(() =>
    new Date().toLocaleTimeString('pl-PL'),
  );
  const [notice, setNotice] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [rooms, setRooms] = useState<ApiRoomSummary[]>([]);
  const [issues, setIssues] = useState<ApiIssue[]>([]);
  const [reservations, setReservations] = useState<ApiReservation[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [logs, setLogs] = useState<SystemLogItem[]>([]);
  const [aiMetrics, setAiMetrics] = useState<AiMetricsResponse | null>(null);

  const [resDateFilter, setResDateFilter] = useState('');
  const [resStatusFilter, setResStatusFilter] = useState('ACTIVE');
  const [issueStatusFilter, setIssueStatusFilter] = useState('ALL');

  const [resolveTarget, setResolveTarget] = useState<ApiIssue | null>(null);
  const [resolutionText, setResolutionText] = useState('');

  const [cancelTarget, setCancelTarget] = useState<ApiReservation | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [newRoomId, setNewRoomId] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomFloor, setNewRoomFloor] = useState('1');
  const [newRoomType, setNewRoomType] = useState('Sala Ćwiczeniowa');
  const [newRoomCapacity, setNewRoomCapacity] = useState('30');
  const [newRoomProjector, setNewRoomProjector] = useState(true);
  const [newRoomEquipment, setNewRoomEquipment] = useState('Rzutnik, Tablica');

  useEffect(() => {
    if (!isAdmin && (activeTab === 'users' || activeTab === 'logs')) {
      setActiveTab('reservations');
    }
  }, [isAdmin, activeTab]);

  const loadAll = useCallback(async () => {
    try {
      const [ov, rms, iss, resList] = await Promise.all([
        ApiService.fetchAdminOverview(),
        ApiService.fetchAdminRooms(),
        ApiService.fetchIssues(issueStatusFilter),
        ApiService.fetchAdminReservations({
          date: resDateFilter || undefined,
          status: resStatusFilter,
        }),
      ]);
      setOverview(ov);
      setRooms(rms);
      setIssues(iss);
      setReservations(resList);

      if (isAdmin) {
        const [usr, metrics, sysLogs] = await Promise.all([
          ApiService.fetchAdminUsers(),
          ApiService.fetchAiMetrics(),
          ApiService.fetchSystemLogs(60),
        ]);
        setUsers(usr);
        setAiMetrics(metrics);
        setLogs(sysLogs);
      }
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się odświeżyć danych panelu.'),
        type: 'error',
      });
    }
  }, [isAdmin, issueStatusFilter, resDateFilter, resStatusFilter]);

  useEffect(() => {
    void loadAll();
    const poll = setInterval(() => void loadAll(), 15000);
    const clock = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString('pl-PL'));
    }, 1000);

    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [loadAll]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setResolveTarget(null);
        setCancelTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSetIssueInProgress = async (issue: ApiIssue) => {
    try {
      await ApiService.updateIssueStatus(issue.id, 'IN_PROGRESS');
      setNotice({
        message: `Usterka w sali ${issue.roomId} oznaczona jako W TRAKCIE naprawy.`,
        type: 'info',
      });
      await loadAll();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się zmienić statusu usterki.'),
        type: 'error',
      });
    }
  };

  const handleResolveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!resolveTarget || resolutionText.trim().length < 3 || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await ApiService.resolveIssue(resolveTarget.id, resolutionText.trim());
      setNotice({
        message: `Zamknięto usterkę w sali ${resolveTarget.roomId}. Sala jest ponownie dostępna.`,
        type: 'success',
      });
      setResolveTarget(null);
      setResolutionText('');
      await loadAll();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Błąd podczas zamykania usterki.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelReservation = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await ApiService.cancelAdminReservation(
        cancelTarget.id,
        cancelReason.trim() || undefined,
      );
      setNotice({
        message: `Anulowano rezerwację sali ${cancelTarget.room.id}.`,
        type: 'success',
      });
      setCancelTarget(null);
      setCancelReason('');
      await loadAll();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się anulować rezerwacji.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await ApiService.createAdminRoom({
        id: newRoomId.trim(),
        name: newRoomName.trim(),
        building: 'TO',
        floor: Number(newRoomFloor),
        type: newRoomType,
        capacity: Number(newRoomCapacity),
        hasProjector: newRoomProjector,
        equipment: newRoomEquipment
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        isActive: true,
      });
      setNotice({ message: `Dodano salę ${newRoomId.trim()}.`, type: 'success' });
      setNewRoomId('');
      setNewRoomName('');
      await loadAll();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się utworzyć sali.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleRoomActive = async (room: ApiRoomSummary) => {
    try {
      await ApiService.updateAdminRoom(room.id, { isActive: !room.isActive });
      setNotice({
        message: `Sala ${room.id} została ${room.isActive ? 'wyłączona z rezerwacji' : 'ponownie aktywowana'}.`,
        type: 'success',
      });
      await loadAll();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się zaktualizować sali.'),
        type: 'error',
      });
    }
  };

  const handleUpdateUser = async (
    userId: string,
    payload: { role?: string; isActive?: boolean; unlock?: boolean },
  ) => {
    try {
      await ApiService.updateAdminUser(userId, payload);
      setNotice({ message: 'Zaktualizowano konto użytkownika.', type: 'success' });
      await loadAll();
    } catch (error: unknown) {
      setNotice({
        message: getErrorMessage(error, 'Nie udało się zaktualizować użytkownika.'),
        type: 'error',
      });
    }
  };

  return (
    <div className="staff-panel">
      <InlineNotice
        message={notice?.message || null}
        type={notice?.type || 'info'}
        onDismiss={() => setNotice(null)}
      />

      <div className="staff-banner">
        <div>
          <h2>{isAdmin ? 'Panel Administracyjny i Portierni' : 'Panel Portierni'}</h2>
          <p className="subtitle">
            {isAdmin
              ? 'Zarządzanie salami, rezerwacjami, usterkami, użytkownikami i monitoringiem (Budynek TO)'
              : 'Bieżąca obsługa rezerwacji, wydawania kluczy i zgłoszeń usterek (Budynek TO)'}
          </p>
        </div>
        <div className="staff-clock" aria-label="Aktualna godzina">
          {currentTime}
        </div>
      </div>

      {overview && (
        <section className="kpi-grid" aria-label="Podsumowanie systemu">
          <div className="kpi-card">
            <span className="kpi-label">Aktywne sale</span>
            <strong className="kpi-value">
              {overview.activeRooms} / {overview.totalRooms}
            </strong>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Rezerwacje dziś</span>
            <strong className="kpi-value">{overview.activeReservationsToday}</strong>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Otwarte usterki</span>
            <strong
              className={`kpi-value ${overview.openIssues > 0 ? 'text-danger' : ''}`}
            >
              {overview.openIssues}
            </strong>
          </div>
          {isAdmin && (
            <div className="kpi-card">
              <span className="kpi-label">Użytkownicy / Zapytania AI (24h)</span>
              <strong className="kpi-value">
                {overview.totalUsers ?? 0} / {overview.aiQueriesLast24h ?? 0}
              </strong>
            </div>
          )}
        </section>
      )}

      <nav className="staff-tabs" role="tablist" aria-label="Sekcje zarządzania">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reservations'}
          className={`pill ${activeTab === 'reservations' ? 'active' : ''}`}
          onClick={() => setActiveTab('reservations')}
        >
          Rezerwacje i klucze ({reservations.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'issues'}
          className={`pill ${activeTab === 'issues' ? 'active' : ''}`}
          onClick={() => setActiveTab('issues')}
        >
          Usterki ({issues.filter((i) => i.status !== 'CLOSED').length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rooms'}
          className={`pill ${activeTab === 'rooms' ? 'active' : ''}`}
          onClick={() => setActiveTab('rooms')}
        >
          Sale ({rooms.length})
        </button>
        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            className={`pill ${activeTab === 'users' ? 'active' : ''}`}
            onClick={() => setActiveTab('users')}
          >
            Użytkownicy i role ({users.length})
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'logs'}
            className={`pill ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            Logi i monitoring
          </button>
        )}
      </nav>

      {/* ZAKŁADKA: REZERWACJE */}
      {activeTab === 'reservations' && (
        <section>
          <div className="filter-bar">
            <label className="inline-field">
              Data
              <input
                type="date"
                value={resDateFilter}
                onChange={(e) => setResDateFilter(e.target.value)}
              />
            </label>
            <label className="inline-field">
              Status
              <select
                value={resStatusFilter}
                onChange={(e) => setResStatusFilter(e.target.value)}
              >
                <option value="ACTIVE">Aktywne</option>
                <option value="CANCELLED">Anulowane</option>
                <option value="ALL">Wszystkie</option>
              </select>
            </label>
            {resDateFilter && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setResDateFilter('')}
              >
                Wszystkie daty
              </button>
            )}
          </div>

          <div className="reservation-list">
            {reservations.length === 0 ? (
              <p className="reservation-empty">Brak rezerwacji dla wybranych filtrów.</p>
            ) : (
              reservations.map((res) => (
                <div
                  key={res.id}
                  className={`reservation-card ${
                    res.status === 'CANCELLED' ? 'reservation-cancelled' : ''
                  }`}
                >
                  <div>
                    <div className="reservation-title-row">
                      <h3>
                        Sala {res.room.id} ({res.room.name || res.room.type})
                      </h3>
                      <span
                        className={`badge ${
                          res.status === 'ACTIVE' ? 'badge-success' : 'badge-taken'
                        }`}
                      >
                        {res.status === 'ACTIVE' ? 'Aktywna' : 'Anulowana'}
                      </span>
                    </div>
                    <p>
                      Prowadzący: <strong>{res.user?.name || '—'}</strong> ({res.user?.email || '—'})
                    </p>
                    <p>
                      <strong>{res.date}</strong> | {res.startTime} – {res.endTime} | Temat:{' '}
                      {res.subject}
                    </p>
                    {res.cancelReason && (
                      <p className="cancel-reason-note">Powód: {res.cancelReason}</p>
                    )}
                  </div>
                  {res.status === 'ACTIVE' && (
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      onClick={() => {
                        setCancelTarget(res);
                        setCancelReason('');
                      }}
                    >
                      Anuluj / Zakończ
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* ZAKŁADKA: USTERKI */}
      {activeTab === 'issues' && (
        <section>
          <div className="filter-bar">
            <label className="inline-field">
              Status zgłoszeń
              <select
                value={issueStatusFilter}
                onChange={(e) => setIssueStatusFilter(e.target.value)}
              >
                <option value="ALL">Wszystkie</option>
                <option value="OPEN">Otwarte</option>
                <option value="IN_PROGRESS">W trakcie naprawy</option>
                <option value="CLOSED">Zamknięte</option>
              </select>
            </label>
          </div>

          <div className="reservation-list">
            {issues.length === 0 ? (
              <p className="reservation-empty">Brak zgłoszeń serwisowych.</p>
            ) : (
              issues.map((issue) => (
                <div
                  key={issue.id}
                  className={`room-card ${issue.status !== 'CLOSED' ? 'issue-card' : ''}`}
                >
                  <div className="room-info">
                    <div className="reservation-title-row">
                      <h3>
                        Sala {issue.roomId} – {issue.room?.name}
                      </h3>
                      <span
                        className={`badge ${
                          issue.status === 'CLOSED'
                            ? 'badge-success'
                            : issue.status === 'IN_PROGRESS'
                              ? 'badge-warning'
                              : 'badge-taken'
                        }`}
                      >
                        {issue.status}
                      </span>
                    </div>
                    <p>
                      <strong>Zgłoszenie:</strong> {issue.description}
                    </p>
                    <p>
                      Zgłosił: {issue.reporter?.name} ({new Date(issue.createdAt).toLocaleString('pl-PL')})
                    </p>
                    {issue.resolution && (
                      <p>
                        <strong>Naprawa:</strong> {issue.resolution} ({issue.resolver?.name || 'serwis'})
                      </p>
                    )}
                  </div>
                  {issue.status !== 'CLOSED' && (
                    <div className="card-actions">
                      {issue.status === 'OPEN' && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => void handleSetIssueInProgress(issue)}
                        >
                          W trakcie
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setResolveTarget(issue);
                          setResolutionText('');
                        }}
                      >
                        Zamknij usterkę
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* ZAKŁADKA: SALE */}
      {activeTab === 'rooms' && (
        <section>
          {isAdmin && (
            <form className="admin-form-card" onSubmit={handleCreateRoom}>
              <h3>Dodaj nową salę (Budynek TO)</h3>
              <div className="admin-form-grid">
                <div className="input-group">
                  <label htmlFor="new-room-id">Numer sali</label>
                  <input
                    id="new-room-id"
                    value={newRoomId}
                    onChange={(e) => setNewRoomId(e.target.value)}
                    placeholder="np. 215"
                    required
                  />
                </div>
                <div className="input-group">
                  <label htmlFor="new-room-name">Nazwa sali</label>
                  <input
                    id="new-room-name"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="np. Pracownia sieciowa"
                    required
                  />
                </div>
                <div className="input-group">
                  <label htmlFor="new-room-floor">Piętro</label>
                  <select
                    id="new-room-floor"
                    value={newRoomFloor}
                    onChange={(e) => setNewRoomFloor(e.target.value)}
                  >
                    <option value="-1">-1</option>
                    <option value="0">0 (Parter)</option>
                    <option value="1">1</option>
                    <option value="2">2</option>
                  </select>
                </div>
                <div className="input-group">
                  <label htmlFor="new-room-type">Typ</label>
                  <select
                    id="new-room-type"
                    value={newRoomType}
                    onChange={(e) => setNewRoomType(e.target.value)}
                  >
                    <option value="Sala Ćwiczeniowa">Sala Ćwiczeniowa</option>
                    <option value="Lab. Komputerowe">Lab. Komputerowe</option>
                    <option value="Pracownia Specjalistyczna">Pracownia Specjalistyczna</option>
                    <option value="Aula Wykładowa">Aula Wykładowa</option>
                  </select>
                </div>
                <div className="input-group">
                  <label htmlFor="new-room-cap">Pojemność</label>
                  <input
                    id="new-room-cap"
                    type="number"
                    min="1"
                    max="500"
                    value={newRoomCapacity}
                    onChange={(e) => setNewRoomCapacity(e.target.value)}
                    required
                  />
                </div>
                <div className="input-group">
                  <label htmlFor="new-room-eq">Wyposażenie (po przecinku)</label>
                  <input
                    id="new-room-eq"
                    value={newRoomEquipment}
                    onChange={(e) => setNewRoomEquipment(e.target.value)}
                  />
                </div>
              </div>
              <div className="admin-form-footer">
                <label className="checkbox-inline">
                  <input
                    type="checkbox"
                    checked={newRoomProjector}
                    onChange={(e) => setNewRoomProjector(e.target.checked)}
                  />
                  Posiada rzutnik
                </label>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Dodawanie...' : 'Dodaj salę'}
                </button>
              </div>
            </form>
          )}

          <div className="reservation-list">
            {rooms.map((room) => (
              <div
                key={room.id}
                className={`room-card ${!room.isActive ? 'reservation-cancelled' : ''}`}
              >
                <div className="room-info">
                  <div className="reservation-title-row">
                    <h3>
                      Sala {room.id} – {room.name}
                    </h3>
                    <span className={`badge ${room.isActive ? 'badge-success' : 'badge-taken'}`}>
                      {room.isActive ? 'Aktywna' : 'Wyłączona'}
                    </span>
                    {room.hasIssue && <span className="badge badge-warning">Usterka</span>}
                  </div>
                  <p>
                    Budynek {room.building}, {formatFloor(room.floor)} &middot; {room.type} &middot;{' '}
                    {room.capacity} miejsc &middot; {room.hasProjector ? 'Rzutnik' : 'Bez rzutnika'}
                  </p>
                  {room.equipment?.length > 0 && (
                    <p>Wyposażenie: {room.equipment.join(', ')}</p>
                  )}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      room.isActive ? 'btn-danger-outline' : 'btn-primary'
                    }`}
                    onClick={() => void handleToggleRoomActive(room)}
                  >
                    {room.isActive ? 'Wyłącz salę' : 'Aktywuj salę'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ZAKŁADKA: UŻYTKOWNICY (TYLKO ADMIN) */}
      {activeTab === 'users' && isAdmin && (
        <section>
          <div className="reservation-list">
            {users.map((user) => {
              const isLocked =
                Boolean(user.lockedUntil) && new Date(user.lockedUntil!) > new Date();
              return (
                <div key={user.id} className="room-card">
                  <div className="room-info">
                    <div className="reservation-title-row">
                      <h3>{user.name}</h3>
                      <span className={`badge ${user.isActive ? 'badge-success' : 'badge-taken'}`}>
                        {user.isActive ? 'Aktywne' : 'Dezaktywowane'}
                      </span>
                      {isLocked && <span className="badge badge-warning">Zablokowane (brute-force)</span>}
                    </div>
                    <p>
                      {user.email} &middot; Rezerwacje: {user._count.reservations} &middot; Zgłoszenia:{' '}
                      {user._count.reportedIssues}
                    </p>
                  </div>
                  <div className="card-actions">
                    <label className="sr-only" htmlFor={`role-${user.id}`}>
                      Rola użytkownika {user.name}
                    </label>
                    <select
                      id={`role-${user.id}`}
                      className="role-select-inline"
                      value={user.role}
                      onChange={(e) =>
                        void handleUpdateUser(user.id, { role: e.target.value })
                      }
                    >
                      <option value="wykladowca">wykladowca</option>
                      <option value="portiernia">portiernia</option>
                      <option value="admin">admin</option>
                    </select>
                    {isLocked && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => void handleUpdateUser(user.id, { unlock: true })}
                      >
                        Odblokuj
                      </button>
                    )}
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        user.isActive ? 'btn-danger-outline' : 'btn-primary'
                      }`}
                      onClick={() =>
                        void handleUpdateUser(user.id, { isActive: !user.isActive })
                      }
                    >
                      {user.isActive ? 'Dezaktywuj' : 'Aktywuj'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ZAKŁADKA: LOGI I MONITORING (TYLKO ADMIN) */}
      {activeTab === 'logs' && isAdmin && (
        <section>
          {aiMetrics && (
            <div className="admin-form-card">
              <h3>Monitoring asystenta AI</h3>
              <p className="subtitle">
                Ostatnie zapytania: <strong>{aiMetrics.totalRecent}</strong> &middot; Średni czas:{' '}
                <strong>{aiMetrics.avgLatencyMs} ms</strong> &middot; Błędy:{' '}
                <strong>{aiMetrics.errorCount}</strong> &middot; Tryb awaryjny (fallback):{' '}
                <strong>{aiMetrics.degradedCount}</strong>
              </p>
            </div>
          )}

          <h3 className="section-title">Ostatnie zdarzenia operacyjne i bezpieczeństwa</h3>
          <div className="reservation-list">
            {logs.length === 0 ? (
              <p className="reservation-empty">Brak zapisanych logów.</p>
            ) : (
              logs.map((entry) => (
                <div key={entry.id} className="log-row">
                  <div className="log-meta">
                    <span className="badge badge-subtle">{entry.action}</span>
                    <span>{new Date(entry.createdAt).toLocaleString('pl-PL')}</span>
                    {entry.user && <span>{entry.user.email}</span>}
                    {entry.room && <span>Sala {entry.room.id}</span>}
                  </div>
                  {entry.details && <p className="log-details">{entry.details}</p>}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Modal zamykania usterki */}
      {resolveTarget && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resolve-issue-title"
          onClick={() => setResolveTarget(null)}
        >
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              aria-label="Zamknij okno"
              onClick={() => setResolveTarget(null)}
            >
              &times;
            </button>
            <h2 id="resolve-issue-title">Zamknij usterkę – Sala {resolveTarget.roomId}</h2>
            <p className="modal-room-details">Zgłoszenie: {resolveTarget.description}</p>
            <form onSubmit={handleResolveSubmit}>
              <div className="input-group">
                <label htmlFor="resolution-input">Opis wykonanej naprawy</label>
                <input
                  id="resolution-input"
                  className="form-input"
                  value={resolutionText}
                  onChange={(e) => setResolutionText(e.target.value)}
                  placeholder="np. Wymieniono przewód HDMI i przetestowano rzutnik"
                  minLength={3}
                  required
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setResolveTarget(null)}
                  disabled={isSubmitting}
                >
                  Anuluj
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Zapisywanie...' : 'Oznacz jako naprawioną'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal anulowania rezerwacji przez obsługę */}
      {cancelTarget && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-cancel-title"
          onClick={() => setCancelTarget(null)}
        >
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close"
              aria-label="Zamknij okno"
              onClick={() => setCancelTarget(null)}
            >
              &times;
            </button>
            <h2 id="staff-cancel-title">Anuluj rezerwację – Sala {cancelTarget.room.id}</h2>
            <p className="modal-room-details">
              {cancelTarget.user?.name} &middot; {cancelTarget.date} ({cancelTarget.startTime}–
              {cancelTarget.endTime})
            </p>
            <form onSubmit={handleCancelReservation}>
              <div className="input-group">
                <label htmlFor="staff-cancel-reason">Powód anulowania (zapisany w historii)</label>
                <input
                  id="staff-cancel-reason"
                  className="form-input"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="np. Zakończono zajęcia wcześniej / zwrot klucza"
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setCancelTarget(null)}
                  disabled={isSubmitting}
                >
                  Wróć
                </button>
                <button type="submit" className="btn btn-danger" disabled={isSubmitting}>
                  {isSubmitting ? 'Anulowanie...' : 'Potwierdź anulowanie'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}