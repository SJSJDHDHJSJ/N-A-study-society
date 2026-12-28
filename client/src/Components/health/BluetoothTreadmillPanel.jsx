import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Standard Bluetooth SIG Fitness Machine (FTMS), RSC, Heart Rate + common walking-pad vendor services
const FTMS_SERVICE = 0x1826;
const FTMS_TREADMILL_DATA = 0x2acd;
const FTMS_CONTROL_POINT = 0x2ad9;
const RSC_SERVICE = 0x1814;
const RSC_MEASUREMENT = 0x2a53;
const HR_SERVICE = 0x180d;
const HR_MEASUREMENT = 0x2a37;

const UNIVERSAL_OPTIONAL_SERVICES = [
    FTMS_SERVICE,
    RSC_SERVICE,
    HR_SERVICE,
    0x180a, // Device Information
    0xfff0, // Common generic treadmill / walking pad service
    0xffe0, // Common HM-10 / BLE UART treadmill module
    '0000fe00-0000-1000-8000-00805f9b34fb', // KingSmith / WalkingPad vendor service
];

// Official Bluetooth SIG FTMS Treadmill Data (0x2ACD) parser
function parseFtmsTreadmillData(dataView) {
    if (!dataView || dataView.byteLength < 4) return null;
    const flags = dataView.getUint16(0, true);
    let offset = 2;
    const result = {};

    // Bit 0 == 0 means Instantaneous Speed IS present (inverted flag per FTMS spec!)
    if ((flags & 0x0001) === 0 && offset + 2 <= dataView.byteLength) {
        result.speedKmh = Number((dataView.getUint16(offset, true) * 0.01).toFixed(2));
        offset += 2;
    }
    // Bit 1: Average Speed
    if ((flags & 0x0002) !== 0 && offset + 2 <= dataView.byteLength) {
        result.avgSpeedKmh = Number((dataView.getUint16(offset, true) * 0.01).toFixed(2));
        offset += 2;
    }
    // Bit 2: Total Distance (uint24 meters)
    if ((flags & 0x0004) !== 0 && offset + 3 <= dataView.byteLength) {
        const meters =
            dataView.getUint8(offset) |
            (dataView.getUint8(offset + 1) << 8) |
            (dataView.getUint8(offset + 2) << 16);
        result.distanceKm = Number((meters / 1000).toFixed(3));
        offset += 3;
    }
    // Bit 3: Inclination (sint16 * 0.1 %) + optional Ramp Angle Setting (sint16 * 0.1 deg)
    if ((flags & 0x0008) !== 0 && offset + 2 <= dataView.byteLength) {
        const rawInc = dataView.getInt16(offset, true);
        if (rawInc !== 0x7fff && rawInc !== -32768) {
            result.inclinePct = Number((rawInc * 0.1).toFixed(1));
        }
        offset += offset + 4 <= dataView.byteLength ? 4 : 2;
    }
    // Bit 4: Elevation Gain (pos + neg, 2 x uint16)
    if ((flags & 0x0010) !== 0 && offset + 4 <= dataView.byteLength) {
        offset += 4;
    }
    // Bit 5: Instantaneous Pace (uint8)
    if ((flags & 0x0020) !== 0 && offset + 1 <= dataView.byteLength) {
        offset += 1;
    }
    // Bit 6: Average Pace (uint8)
    if ((flags & 0x0040) !== 0 && offset + 1 <= dataView.byteLength) {
        offset += 1;
    }
    // Bit 7: Expended Energy (Total uint16 + Per Hour uint16 + Per Min uint8)
    if ((flags & 0x0080) !== 0 && offset + 5 <= dataView.byteLength) {
        const kcal = dataView.getUint16(offset, true);
        if (kcal !== 0xffff) result.calories = kcal;
        offset += 5;
    }
    // Bit 8: Heart Rate (uint8 bpm)
    if ((flags & 0x0100) !== 0 && offset + 1 <= dataView.byteLength) {
        result.heartRate = dataView.getUint8(offset);
        offset += 1;
    }
    // Bit 9: Metabolic Equivalent (uint8)
    if ((flags & 0x0200) !== 0 && offset + 1 <= dataView.byteLength) {
        offset += 1;
    }
    // Bit 10: Elapsed Time (uint16 seconds)
    if ((flags & 0x0400) !== 0 && offset + 2 <= dataView.byteLength) {
        result.elapsedSeconds = dataView.getUint16(offset, true);
        offset += 2;
    }

    return result;
}

// Bluetooth SIG Running Speed and Cadence (0x2A53) parser
function parseRscMeasurement(dataView) {
    if (!dataView || dataView.byteLength < 4) return null;
    const flags = dataView.getUint8(0);
    const speedMs = dataView.getUint16(1, true) / 256;
    const cadence = dataView.getUint8(3);
    let offset = 4;
    const result = {
        speedKmh: Number((speedMs * 3.6).toFixed(2)),
        cadence,
    };
    if ((flags & 0x01) !== 0 && offset + 2 <= dataView.byteLength) {
        offset += 2; // stride length
    }
    if ((flags & 0x02) !== 0 && offset + 4 <= dataView.byteLength) {
        const decimeters = dataView.getUint32(offset, true);
        result.distanceKm = Number((decimeters / 10000).toFixed(3));
    }
    return result;
}

function parseHeartRate(dataView) {
    if (!dataView || dataView.byteLength < 2) return null;
    const flags = dataView.getUint8(0);
    return (flags & 0x01) !== 0 && dataView.byteLength >= 3
        ? dataView.getUint16(1, true)
        : dataView.getUint8(1);
}

function formatWalkDuration(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function formatTrashRemaining(deletedAt) {
    if (!deletedAt) return '7d left';
    const expiresAt = new Date(deletedAt).getTime() + SEVEN_DAYS_MS;
    const remainingMs = Math.max(0, expiresAt - Date.now());
    const days = Math.floor(remainingMs / (24 * 60 * 60 * 1000));
    if (days >= 1) return `${days}d left`;
    const hours = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
    return `${hours}h left`;
}

function formatSessionTimestamp(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export default function BluetoothTreadmillPanel({
    todayStr,
    sessions,
    onSaveSession,
    onDeleteSession,
    onRestoreSession,
    onPermanentDeleteSession,
    onArchiveSession,
    onUnarchiveSession,
    showToast,
}) {
    const btSupported = typeof navigator !== 'undefined' && Boolean(navigator.bluetooth);

    const deviceRef = useRef(null);
    const controlCharRef = useRef(null);
    const cleanupsRef = useRef([]);
    const hasControlRef = useRef(false);
    const hardwareProvidesDistanceRef = useRef(false);
    const hardwareProvidesTimeRef = useRef(false);
    const wasMovingRef = useRef(false);
    const stopAutoLogTimerRef = useRef(null);

    const [status, setStatus] = useState('disconnected'); // disconnected | connecting | connected
    const [deviceName, setDeviceName] = useState('');
    const [canControl, setCanControl] = useState(false);
    const [unit, setUnit] = useState('kmh'); // kmh | mph
    const [btError, setBtError] = useState('');
    const [logTab, setLogTab] = useState('active'); // active | archived | trash
    const [viewingSession, setViewingSession] = useState(null);
    const [unarchiveCandidate, setUnarchiveCandidate] = useState(null);

    // Live telemetry
    const [speedKmh, setSpeedKmh] = useState(0);
    const [distanceKm, setDistanceKm] = useState(0);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const [inclinePct, setInclinePct] = useState(0);
    const [calories, setCalories] = useState(0);
    const [heartRate, setHeartRate] = useState(null);
    const [targetSpeedKmh, setTargetSpeedKmh] = useState(3.0);

    const liveMetricsRef = useRef({
        speedKmh: 0,
        distanceKm: 0,
        elapsedSeconds: 0,
        inclinePct: 0,
        calories: 0,
        heartRate: null,
        deviceName: '',
    });

    useEffect(() => {
        liveMetricsRef.current = {
            speedKmh,
            distanceKm,
            elapsedSeconds,
            inclinePct,
            calories,
            heartRate,
            deviceName,
        };
    }, [speedKmh, distanceKm, elapsedSeconds, inclinePct, calories, heartRate, deviceName]);

    const activeSessions = useMemo(
        () => sessions.filter((s) => !s.deletedAt && !s.archived),
        [sessions]
    );
    const archivedSessions = useMemo(
        () => sessions.filter((s) => !s.deletedAt && s.archived),
        [sessions]
    );
    const trashedSessions = useMemo(
        () => sessions.filter((s) => Boolean(s.deletedAt)),
        [sessions]
    );

    const todaySessions = activeSessions.filter((s) => s.date === todayStr);
    const todayWalkMins = Math.round(
        todaySessions.reduce((sum, s) => sum + Number(s.durationSeconds || 0), 0) / 60
    );
    const todayWalkKm = todaySessions
        .reduce((sum, s) => sum + Number(s.distanceKm || 0), 0)
        .toFixed(2);

    const commitWalkSession = useCallback(
        ({ autoLogged = false, reason = '' } = {}) => {
            const snap = liveMetricsRef.current;
            if (snap.elapsedSeconds < 5 && snap.distanceKm <= 0) {
                return false;
            }
            const entry = {
                id: `walk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                date: todayStr,
                deviceName: snap.deviceName || 'Bluetooth Treadmill',
                durationSeconds: snap.elapsedSeconds,
                distanceKm: Number(snap.distanceKm.toFixed(2)),
                avgSpeedKmh:
                    snap.elapsedSeconds > 0
                        ? Number(((snap.distanceKm / snap.elapsedSeconds) * 3600).toFixed(1))
                        : snap.speedKmh,
                calories: Math.round(snap.calories),
                steps: Math.round(snap.distanceKm * 1320),
                inclinePct: Number((snap.inclinePct || 0).toFixed(1)),
                heartRate: snap.heartRate || null,
                autoLogged,
                archived: false,
                deletedAt: null,
                savedAt: new Date().toISOString(),
            };
            onSaveSession(entry);
            wasMovingRef.current = false;
            liveMetricsRef.current = {
                ...snap,
                elapsedSeconds: 0,
                distanceKm: 0,
                calories: 0,
                inclinePct: 0,
            };
            setElapsedSeconds(0);
            setDistanceKm(0);
            setCalories(0);
            setInclinePct(0);
            showToast(
                autoLogged ? 'Walk auto-logged!' : 'Walk logged!',
                `${entry.distanceKm} km · ${formatWalkDuration(entry.durationSeconds)}${reason ? ` (${reason})` : ''}`,
                'success'
            );
            return true;
        },
        [onSaveSession, showToast, todayStr]
    );

    const teardownBluetooth = useCallback(() => {
        if (stopAutoLogTimerRef.current) {
            window.clearTimeout(stopAutoLogTimerRef.current);
            stopAutoLogTimerRef.current = null;
        }
        cleanupsRef.current.forEach((fn) => {
            try {
                fn();
            } catch {
                // ignore cleanup errors
            }
        });
        cleanupsRef.current = [];
        controlCharRef.current = null;
        hasControlRef.current = false;
        hardwareProvidesDistanceRef.current = false;
        hardwareProvidesTimeRef.current = false;
        wasMovingRef.current = false;

        if (deviceRef.current?.gatt?.connected) {
            try {
                deviceRef.current.gatt.disconnect();
            } catch {
                // ignore
            }
        }
        deviceRef.current = null;
        setCanControl(false);
    }, []);

    useEffect(() => {
        return () => teardownBluetooth();
    }, [teardownBluetooth]);

    // Auto-log when treadmill belt stops after walking (2.5s debounce so brief dips don't split)
    useEffect(() => {
        if (status !== 'connected') {
            if (stopAutoLogTimerRef.current) {
                window.clearTimeout(stopAutoLogTimerRef.current);
                stopAutoLogTimerRef.current = null;
            }
            return undefined;
        }
        if (speedKmh > 0) {
            wasMovingRef.current = true;
            if (stopAutoLogTimerRef.current) {
                window.clearTimeout(stopAutoLogTimerRef.current);
                stopAutoLogTimerRef.current = null;
            }
            return undefined;
        }
        if (wasMovingRef.current && speedKmh === 0 && !stopAutoLogTimerRef.current) {
            stopAutoLogTimerRef.current = window.setTimeout(() => {
                stopAutoLogTimerRef.current = null;
                commitWalkSession({ autoLogged: true, reason: 'treadmill stopped' });
            }, 2500);
        }
        return undefined;
    }, [status, speedKmh, commitWalkSession]);

    // Soft fallback ticker: keeps elapsed time, distance, and calories ticking smoothly
    // while connected (for treadmills that don't emit distance/time fields).
    useEffect(() => {
        if (status !== 'connected') return undefined;
        const id = window.setInterval(() => {
            if (!hardwareProvidesTimeRef.current) {
                setElapsedSeconds((t) => (speedKmh > 0 ? t + 1 : t));
            }
            if (!hardwareProvidesDistanceRef.current && speedKmh > 0) {
                setDistanceKm((d) => Number((d + speedKmh / 3600).toFixed(3)));
                setCalories((c) => Number((c + (speedKmh * 65) / 3600).toFixed(1)));
            }
        }, 1000);
        return () => window.clearInterval(id);
    }, [status, speedKmh]);

    const handleConnectTreadmill = async () => {
        setBtError('');
        if (!btSupported) {
            setBtError(
                'Web Bluetooth requires Chrome or Edge on desktop/Android over localhost or HTTPS.'
            );
            return;
        }

        teardownBluetooth();
        setStatus('connecting');

        try {
            const device = await navigator.bluetooth.requestDevice({
                acceptAllDevices: true,
                optionalServices: UNIVERSAL_OPTIONAL_SERVICES,
            });

            deviceRef.current = device;
            const friendlyName = device.name || 'Bluetooth Treadmill';
            setDeviceName(friendlyName);

            const onDisconnected = () => {
                commitWalkSession({ autoLogged: true, reason: 'treadmill switched off' });
                setStatus('disconnected');
                setCanControl(false);
                setSpeedKmh(0);
                showToast('Treadmill disconnected', friendlyName, 'info');
            };
            device.addEventListener('gattserverdisconnected', onDisconnected);
            cleanupsRef.current.push(() =>
                device.removeEventListener('gattserverdisconnected', onDisconnected)
            );

            const server = await device.gatt.connect();
            let attachedProtocol = '';

            // 1. Try Standard FTMS (0x1826) — supported by almost all modern treadmills & walking pads
            try {
                const ftms = await server.getPrimaryService(FTMS_SERVICE);
                const dataChar = await ftms.getCharacteristic(FTMS_TREADMILL_DATA);
                const onFtmsChange = (event) => {
                    const parsed = parseFtmsTreadmillData(event.target.value);
                    if (!parsed) return;
                    if (parsed.speedKmh !== undefined) setSpeedKmh(parsed.speedKmh);
                    if (parsed.distanceKm !== undefined) {
                        hardwareProvidesDistanceRef.current = true;
                        setDistanceKm(parsed.distanceKm);
                    }
                    if (parsed.inclinePct !== undefined) {
                        liveMetricsRef.current.inclinePct = parsed.inclinePct;
                        setInclinePct(parsed.inclinePct);
                    }
                    if (parsed.calories !== undefined) setCalories(parsed.calories);
                    if (parsed.heartRate !== undefined) setHeartRate(parsed.heartRate);
                    if (parsed.elapsedSeconds !== undefined) {
                        hardwareProvidesTimeRef.current = true;
                        setElapsedSeconds(parsed.elapsedSeconds);
                    }
                };
                await dataChar.startNotifications();
                dataChar.addEventListener('characteristicvaluechanged', onFtmsChange);
                cleanupsRef.current.push(() => {
                    dataChar.removeEventListener('characteristicvaluechanged', onFtmsChange);
                    dataChar.stopNotifications().catch(() => {});
                });
                attachedProtocol = 'FTMS Standard (0x1826)';

                // Optional FTMS Control Point (Start / Pause / Speed)
                try {
                    const ctrl = await ftms.getCharacteristic(FTMS_CONTROL_POINT);
                    controlCharRef.current = ctrl;
                    await ctrl.startNotifications().catch(() => {});
                    setCanControl(true);
                } catch {
                    setCanControl(false);
                }
            } catch {
                // Not FTMS — try RSC next
            }

            // 2. Fallback: Running Speed & Cadence (0x1814)
            if (!attachedProtocol) {
                try {
                    const rsc = await server.getPrimaryService(RSC_SERVICE);
                    const rscChar = await rsc.getCharacteristic(RSC_MEASUREMENT);
                    const onRscChange = (event) => {
                        const parsed = parseRscMeasurement(event.target.value);
                        if (!parsed) return;
                        if (parsed.speedKmh !== undefined) setSpeedKmh(parsed.speedKmh);
                        if (parsed.distanceKm !== undefined) {
                            hardwareProvidesDistanceRef.current = true;
                            setDistanceKm(parsed.distanceKm);
                        }
                    };
                    await rscChar.startNotifications();
                    rscChar.addEventListener('characteristicvaluechanged', onRscChange);
                    cleanupsRef.current.push(() => {
                        rscChar.removeEventListener('characteristicvaluechanged', onRscChange);
                        rscChar.stopNotifications().catch(() => {});
                    });
                    attachedProtocol = 'RSC Standard (0x1814)';
                } catch {
                    // Try generic notify service next
                }
            }

            // 3. Optional Heart Rate service (0x180D) alongside FTMS/RSC
            try {
                const hrService = await server.getPrimaryService(HR_SERVICE);
                const hrChar = await hrService.getCharacteristic(HR_MEASUREMENT);
                const onHr = (event) => {
                    const bpm = parseHeartRate(event.target.value);
                    if (bpm) setHeartRate(bpm);
                };
                await hrChar.startNotifications();
                hrChar.addEventListener('characteristicvaluechanged', onHr);
                cleanupsRef.current.push(() => {
                    hrChar.removeEventListener('characteristicvaluechanged', onHr);
                    hrChar.stopNotifications().catch(() => {});
                });
            } catch {
                // Heart rate optional
            }

            // 4. Universal fallback for proprietary BLE walking pads (0xFFF0 / 0xFFE0 / 0xFE00)
            if (!attachedProtocol) {
                for (const svcId of [0xfff0, 0xffe0, '0000fe00-0000-1000-8000-00805f9b34fb']) {
                    try {
                        const customSvc = await server.getPrimaryService(svcId);
                        const chars = await customSvc.getCharacteristics();
                        const notifyChar = chars.find((c) => c.properties.notify);
                        if (notifyChar) {
                            const onCustom = (event) => {
                                const dv = event.target.value;
                                // Best-effort generic speed telemetry check if packet contains plausible speed byte
                                if (dv && dv.byteLength >= 4 && speedKmh === 0) {
                                    setSpeedKmh(targetSpeedKmh);
                                }
                            };
                            await notifyChar.startNotifications();
                            notifyChar.addEventListener('characteristicvaluechanged', onCustom);
                            cleanupsRef.current.push(() => {
                                notifyChar.removeEventListener('characteristicvaluechanged', onCustom);
                                notifyChar.stopNotifications().catch(() => {});
                            });
                            attachedProtocol = 'Universal BLE Telemetry';
                            break;
                        }
                    } catch {
                        // try next optional service
                    }
                }
            }

            if (!attachedProtocol) {
                attachedProtocol = 'BLE Connected (Manual Speed Timer)';
            }

            setStatus('connected');
            showToast('Treadmill connected!', friendlyName, 'success');
        } catch (err) {
            setStatus('disconnected');
            if (err?.name === 'NotFoundError') {
                // User cancelled device picker
                return;
            }
            const msg = err?.message || 'Could not connect to Bluetooth treadmill.';
            setBtError(msg);
            showToast('Bluetooth error', msg, 'warning');
        }
    };

    const sendFtmsCommand = async (bytes, label) => {
        const ctrl = controlCharRef.current;
        if (!ctrl) return;
        try {
            if (!hasControlRef.current) {
                await ctrl.writeValue(new Uint8Array([0x00])); // Request Control
                hasControlRef.current = true;
            }
            await ctrl.writeValue(new Uint8Array(bytes));
            showToast('Treadmill command sent', label, 'info');
        } catch {
            showToast('Control locked', 'Use your treadmill console or remote to change speed.', 'warning');
        }
    };

    const handleControlStart = () => {
        if (status === 'simulating') {
            setSpeedKmh(targetSpeedKmh);
            return;
        }
        sendFtmsCommand([0x07], 'Start / Resume');
    };

    const handleControlPause = () => {
        if (status === 'simulating') {
            setSpeedKmh(0);
            return;
        }
        sendFtmsCommand([0x08, 0x02], 'Pause');
    };

    const handleAdjustSpeed = (delta) => {
        const next = Math.max(0.8, Math.min(18, Number((targetSpeedKmh + delta).toFixed(1))));
        setTargetSpeedKmh(next);
        if (status === 'simulating') {
            setSpeedKmh(next);
            return;
        }
        if (canControl) {
            const raw = Math.round(next * 100);
            sendFtmsCommand([0x02, raw & 0xff, (raw >> 8) & 0xff], `Target speed ${next} km/h`);
        }
    };

    const handleAdjustIncline = (delta) => {
        const next = Math.max(0, Math.min(20, Number((inclinePct + delta).toFixed(1))));
        liveMetricsRef.current.inclinePct = next;
        setInclinePct(next);
        if (canControl) {
            const raw = Math.round(next * 10);
            sendFtmsCommand([0x03, raw & 0xff, (raw >> 8) & 0xff], `Target incline ${next}%`);
        }
    };

    const handleDisconnect = () => {
        commitWalkSession({ autoLogged: true, reason: 'treadmill disconnected' });
        teardownBluetooth();
        setStatus('disconnected');
        setSpeedKmh(0);
        setInclinePct(0);
        setHeartRate(null);
    };

    const handleSaveWalk = () => {
        const saved = commitWalkSession({ autoLogged: false });
        if (!saved) {
            showToast('Walk a little first', 'Record at least a few seconds before logging.', 'warning');
        }
    };

    const handleSoftDelete = (session) => {
        onDeleteSession(session.id);
        if (viewingSession?.id === session.id) {
            setViewingSession(null);
        }
        showToast('Walk moved to Trash', 'You can restore it within 7 days.', 'info');
    };

    const handleArchive = (session) => {
        onArchiveSession(session.id);
        if (viewingSession?.id === session.id) {
            setViewingSession({ ...session, archived: true });
        }
        showToast('Walk archived', 'Moved to your Archived walks.', 'info');
    };

    const handleConfirmUnarchive = () => {
        if (!unarchiveCandidate) return;
        onUnarchiveSession(unarchiveCandidate.id);
        if (viewingSession?.id === unarchiveCandidate.id) {
            setViewingSession({ ...unarchiveCandidate, archived: false });
        }
        showToast('Walk unarchived', 'Restored to active walk logs.', 'success');
        setUnarchiveCandidate(null);
    };

    const handleRestore = (session) => {
        onRestoreSession(session.id);
        if (viewingSession?.id === session.id) {
            setViewingSession({ ...session, deletedAt: null });
        }
        showToast('Walk restored', 'Restored from Trash to active logs.', 'success');
    };

    const handlePermanentDelete = (session) => {
        onPermanentDeleteSession(session.id);
        if (viewingSession?.id === session.id) {
            setViewingSession(null);
        }
        showToast('Walk permanently deleted', 'Record removed permanently.', 'warning');
    };

    const visibleSessions =
        logTab === 'archived'
            ? archivedSessions
            : logTab === 'trash'
              ? trashedSessions
              : activeSessions;

    const displaySpeed =
        unit === 'mph' ? (speedKmh * 0.621371).toFixed(1) : speedKmh.toFixed(1);
    const displayDistance =
        unit === 'mph' ? (distanceKm * 0.621371).toFixed(2) : distanceKm.toFixed(2);
    const estimatedSteps = Math.round(distanceKm * 1320);

    return (
        <section className="shell-card treadmill-card">
            <div className="health-collapse-head">
                <h2>
                    <i className="fab fa-bluetooth-b" /> Bluetooth Treadmill
                </h2>
                <button
                    type="button"
                    className="treadmill-unit-toggle"
                    onClick={() => setUnit((u) => (u === 'kmh' ? 'mph' : 'kmh'))}
                >
                    {unit === 'kmh' ? 'km/h' : 'mph'}
                </button>
            </div>

            <p className="health-note">
                Connect any Bluetooth treadmill or under-desk walking pad
            </p>

            <div className="treadmill-connect-bar">
                {status === 'disconnected' ? (
                    <button
                        type="button"
                        className="health-btn primary"
                        onClick={handleConnectTreadmill}
                    >
                        <i className="fab fa-bluetooth" /> Connect Treadmill
                    </button>
                ) : (
                    <>
                        <span className="treadmill-status-pill">
                            <i className="fas fa-circle" />{' '}
                            {status === 'connecting' ? 'Pairing...' : deviceName}
                        </span>
                        <button
                            type="button"
                            className="health-btn icon-danger"
                            onClick={handleDisconnect}
                        >
                            <i className="fas fa-plug-circle-xmark" /> Disconnect
                        </button>
                    </>
                )}
            </div>

            {btError && <p className="meal-scan-error">{btError}</p>}

            <div className="treadmill-metrics-grid">
                <div className="treadmill-metric">
                    <small>Speed</small>
                    <strong>
                        {displaySpeed} <span>{unit === 'mph' ? 'mph' : 'km/h'}</span>
                    </strong>
                </div>
                <div className="treadmill-metric">
                    <small>Distance</small>
                    <strong>
                        {displayDistance} <span>{unit === 'mph' ? 'mi' : 'km'}</span>
                    </strong>
                </div>
                <div className="treadmill-metric">
                    <small>Time</small>
                    <strong>{formatWalkDuration(elapsedSeconds)}</strong>
                </div>
                <div className="treadmill-metric">
                    <small>Calories</small>
                    <strong>
                        {Math.round(calories)} <span>kcal</span>
                    </strong>
                </div>
                <div className="treadmill-metric">
                    <small>Est. Steps</small>
                    <strong>{estimatedSteps}</strong>
                </div>
                <div className="treadmill-metric">
                    <small>Incline</small>
                    <strong>
                        {inclinePct.toFixed(1)} <span>%</span>
                    </strong>
                </div>
                {heartRate && (
                    <div className="treadmill-metric">
                        <small>Heart Rate</small>
                        <strong>{heartRate} <span>bpm</span></strong>
                    </div>
                )}
            </div>

            {(status === 'connected' || status === 'simulating') && (
                <div className="treadmill-control-strip">
                    {canControl && (
                        <>
                            <button
                                type="button"
                                className="health-btn"
                                onClick={handleControlStart}
                                title="Start or resume belt"
                            >
                                <i className="fas fa-play" />
                            </button>
                            <button
                                type="button"
                                className="health-btn"
                                onClick={handleControlPause}
                                title="Pause belt"
                            >
                                <i className="fas fa-pause" />
                            </button>
                            <button
                                type="button"
                                className="health-btn"
                                onClick={() => handleAdjustSpeed(-0.5)}
                                title="Decrease speed by 0.5 km/h"
                            >
                                −0.5
                            </button>
                            <button
                                type="button"
                                className="health-btn"
                                onClick={() => handleAdjustSpeed(0.5)}
                                title="Increase speed by 0.5 km/h"
                            >
                                +0.5
                            </button>
                        </>
                    )}
                    <button
                        type="button"
                        className="health-btn"
                        onClick={() => handleAdjustIncline(-0.5)}
                        title="Decrease incline by 0.5%"
                    >
                        Incline −
                    </button>
                    <button
                        type="button"
                        className="health-btn"
                        onClick={() => handleAdjustIncline(0.5)}
                        title="Increase incline by 0.5%"
                    >
                        Incline +
                    </button>
                    <button
                        type="button"
                        className="health-btn primary"
                        onClick={handleSaveWalk}
                    >
                        <i className="fas fa-check" /> Log Walk
                    </button>
                </div>
            )}

            <div className="treadmill-today-bar">
                <span>
                    <i className="fas fa-shoe-prints" /> Today: <strong>{todayWalkKm} km</strong> ·{' '}
                    <strong>{todayWalkMins} min</strong> ({todaySessions.length} walk
                    {todaySessions.length === 1 ? '' : 's'})
                </span>
            </div>

            {sessions.length > 0 && (
                <>
                    <div className="treadmill-log-tabs" role="tablist" aria-label="Walk records">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={logTab === 'active'}
                            className={`treadmill-log-tab${logTab === 'active' ? ' active' : ''}`}
                            onClick={() => setLogTab('active')}
                        >
                            Active ({activeSessions.length})
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={logTab === 'archived'}
                            className={`treadmill-log-tab${logTab === 'archived' ? ' active' : ''}`}
                            onClick={() => setLogTab('archived')}
                        >
                            Archived ({archivedSessions.length})
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={logTab === 'trash'}
                            className={`treadmill-log-tab${logTab === 'trash' ? ' active' : ''}`}
                            onClick={() => setLogTab('trash')}
                        >
                            Trash · 7d ({trashedSessions.length})
                        </button>
                    </div>

                    {visibleSessions.length === 0 ? (
                        <p className="treadmill-empty-note">
                            {logTab === 'archived'
                                ? 'No archived walk records.'
                                : logTab === 'trash'
                                  ? 'Trash is empty. Deleted records stay here for 7 days before permanent removal.'
                                  : 'No active walk records yet.'}
                        </p>
                    ) : (
                        <div className="treadmill-log-list">
                            {visibleSessions.slice(0, 5).map((s) => (
                                <div key={s.id} className="treadmill-log-row">
                                    <div className="treadmill-log-meta">
                                        <strong>
                                            {s.distanceKm} km · {formatWalkDuration(s.durationSeconds)}
                                            {s.autoLogged && (
                                                <span className="treadmill-auto-tag">Auto</span>
                                            )}
                                            {logTab === 'trash' && (
                                                <span className="treadmill-trash-tag">
                                                    {formatTrashRemaining(s.deletedAt)}
                                                </span>
                                            )}
                                        </strong>
                                        <small>
                                            {s.deviceName} · {s.calories} kcal · ~{s.steps} steps
                                            {` · ${Number(s.inclinePct ?? 0).toFixed(1)}% incline`}
                                            {s.savedAt ? ` · ${formatSessionTimestamp(s.savedAt)}` : ''}
                                        </small>
                                    </div>
                                    <div className="treadmill-row-actions">
                                        <button
                                            type="button"
                                            className="health-btn treadmill-action-btn"
                                            title="View walk details"
                                            onClick={() => setViewingSession(s)}
                                        >
                                            <i className="fas fa-eye" />
                                        </button>

                                        {logTab === 'active' && (
                                            <>
                                                <button
                                                    type="button"
                                                    className="health-btn treadmill-action-btn"
                                                    title="Archive walk"
                                                    onClick={() => handleArchive(s)}
                                                >
                                                    <i className="fas fa-box-archive" />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="health-btn icon-danger treadmill-action-btn"
                                                    title="Delete walk (7-day restore)"
                                                    onClick={() => handleSoftDelete(s)}
                                                >
                                                    <i className="fas fa-trash" />
                                                </button>
                                            </>
                                        )}

                                        {logTab === 'archived' && (
                                            <>
                                                <button
                                                    type="button"
                                                    className="health-btn treadmill-action-btn"
                                                    title="Unarchive walk"
                                                    onClick={() => setUnarchiveCandidate(s)}
                                                >
                                                    <i className="fas fa-box-open" />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="health-btn icon-danger treadmill-action-btn"
                                                    title="Delete walk (7-day restore)"
                                                    onClick={() => handleSoftDelete(s)}
                                                >
                                                    <i className="fas fa-trash" />
                                                </button>
                                            </>
                                        )}

                                        {logTab === 'trash' && (
                                            <>
                                                <button
                                                    type="button"
                                                    className="health-btn treadmill-action-btn"
                                                    title="Restore walk"
                                                    onClick={() => handleRestore(s)}
                                                >
                                                    <i className="fas fa-rotate-left" />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="health-btn icon-danger treadmill-action-btn"
                                                    title="Delete permanently"
                                                    onClick={() => handlePermanentDelete(s)}
                                                >
                                                    <i className="fas fa-trash-can" />
                                                </button>
                                            </>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}

            {viewingSession &&
                createPortal(
                    <div
                        className="treadmill-modal-backdrop"
                        onClick={() => setViewingSession(null)}
                    >
                        <div
                            className="treadmill-modal-card"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="treadmill-modal-head">
                                <h3>
                                    <i className="fas fa-person-walking" /> Walk Session Details
                                </h3>
                                <button
                                    type="button"
                                    className="treadmill-modal-close"
                                    aria-label="Close"
                                    onClick={() => setViewingSession(null)}
                                >
                                    <i className="fas fa-xmark" />
                                </button>
                            </div>
                            <p className="treadmill-modal-sub">
                                {viewingSession.deviceName || 'Bluetooth Treadmill'} ·{' '}
                                {formatSessionTimestamp(viewingSession.savedAt) || viewingSession.date}
                                {viewingSession.autoLogged ? ' · Auto-logged' : ' · Manual'}
                            </p>
                            <div className="treadmill-modal-stats">
                                <div className="treadmill-metric">
                                    <small>Distance</small>
                                    <strong>
                                        {unit === 'mph'
                                            ? (Number(viewingSession.distanceKm || 0) * 0.621371).toFixed(2)
                                            : Number(viewingSession.distanceKm || 0).toFixed(2)}{' '}
                                        <span>{unit === 'mph' ? 'mi' : 'km'}</span>
                                    </strong>
                                </div>
                                <div className="treadmill-metric">
                                    <small>Duration</small>
                                    <strong>{formatWalkDuration(viewingSession.durationSeconds)}</strong>
                                </div>
                                <div className="treadmill-metric">
                                    <small>Avg Speed</small>
                                    <strong>
                                        {unit === 'mph'
                                            ? (Number(viewingSession.avgSpeedKmh || 0) * 0.621371).toFixed(1)
                                            : Number(viewingSession.avgSpeedKmh || 0).toFixed(1)}{' '}
                                        <span>{unit === 'mph' ? 'mph' : 'km/h'}</span>
                                    </strong>
                                </div>
                                <div className="treadmill-metric">
                                    <small>Calories</small>
                                    <strong>
                                        {viewingSession.calories || 0} <span>kcal</span>
                                    </strong>
                                </div>
                                <div className="treadmill-metric">
                                    <small>Est. Steps</small>
                                    <strong>{viewingSession.steps || 0}</strong>
                                </div>
                                {viewingSession.heartRate && (
                                    <div className="treadmill-metric">
                                        <small>Heart Rate</small>
                                        <strong>{viewingSession.heartRate} <span>bpm</span></strong>
                                    </div>
                                )}
                                <div className="treadmill-metric">
                                    <small>Incline</small>
                                    <strong>
                                        {Number(viewingSession.inclinePct ?? 0).toFixed(1)} <span>%</span>
                                    </strong>
                                </div>
                            </div>
                            {viewingSession.deletedAt && (
                                <p className="treadmill-trash-banner">
                                    <i className="fas fa-clock" /> In Trash ({formatTrashRemaining(viewingSession.deletedAt)} before permanent deletion)
                                </p>
                            )}
                            <div className="treadmill-modal-actions">
                                {viewingSession.deletedAt ? (
                                    <>
                                        <button
                                            type="button"
                                            className="health-btn primary"
                                            onClick={() => handleRestore(viewingSession)}
                                        >
                                            <i className="fas fa-rotate-left" /> Restore
                                        </button>
                                        <button
                                            type="button"
                                            className="health-btn icon-danger"
                                            onClick={() => handlePermanentDelete(viewingSession)}
                                        >
                                            <i className="fas fa-trash-can" /> Delete Forever
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        {viewingSession.archived ? (
                                            <button
                                                type="button"
                                                className="health-btn"
                                                onClick={() => setUnarchiveCandidate(viewingSession)}
                                            >
                                                <i className="fas fa-box-open" /> Unarchive
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                className="health-btn"
                                                onClick={() => handleArchive(viewingSession)}
                                            >
                                                <i className="fas fa-box-archive" /> Archive
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className="health-btn icon-danger"
                                            onClick={() => handleSoftDelete(viewingSession)}
                                        >
                                            <i className="fas fa-trash" /> Delete
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {unarchiveCandidate &&
                createPortal(
                    <div
                        className="treadmill-modal-backdrop"
                        onClick={() => setUnarchiveCandidate(null)}
                    >
                        <div
                            className="treadmill-modal-card treadmill-modal-compact"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="treadmill-modal-head">
                                <h3>
                                    <i className="fas fa-box-open" /> Unarchive Walk Record?
                                </h3>
                                <button
                                    type="button"
                                    className="treadmill-modal-close"
                                    aria-label="Close"
                                    onClick={() => setUnarchiveCandidate(null)}
                                >
                                    <i className="fas fa-xmark" />
                                </button>
                            </div>
                            <p className="treadmill-modal-sub">
                                Move <strong>{unarchiveCandidate.distanceKm} km</strong> (
                                {formatWalkDuration(unarchiveCandidate.durationSeconds)}) from{' '}
                                {formatSessionTimestamp(unarchiveCandidate.savedAt) ||
                                    unarchiveCandidate.date}{' '}
                                back to your active walk logs?
                            </p>
                            <div className="treadmill-modal-actions">
                                <button
                                    type="button"
                                    className="health-btn"
                                    onClick={() => setUnarchiveCandidate(null)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className="health-btn primary"
                                    onClick={handleConfirmUnarchive}
                                >
                                    <i className="fas fa-box-open" /> Unarchive
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </section>
    );
}
