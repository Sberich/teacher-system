/* ============================================
   DataManager — Cloud Sync (Google Sheets) + LocalStorage Cache
   (v2: Session Token auth — matches Code-api.js v2)
   ============================================ */
const DataManager = (() => {
    const KEYS = {
        teachers: 'tla_teachers',
        leaveRecords: 'tla_leaveRecords',
        settings: 'tla_settings',
        remarks: 'tla_remarks',
        leaveRequests: 'tla_leaveRequests',
        lateArrivals: 'tla_lateArrivals',
        cloudUrl: 'tla_cloudUrl' // Store Cloud URL separately
    };

    // Session token is kept in sessionStorage only (never persisted to localStorage,
    // never sent anywhere except back to this same Apps Script backend).
    const SESSION_TOKEN_KEY = 'tla_session_token';
    const PERSISTED_SESSION_KEY = 'tla_persisted_session';
    const PERSISTED_SESSION_TTL_MS = 6 * 60 * 60 * 1000;
    let pendingPinPatch = {};

    const defaultSettings = {
        startMonth: 10,
        endMonth: 3,
        fiscalYear: 2569,
        adminPin: '1234'
    };

    function toBEYear(y) {
        const n = Number(y);
        if (!n || isNaN(n)) return 0;
        return n < 2500 ? n + 543 : n;
    }

    function normalizeLeaveType(type) {
        const t = String(type || '').trim().toLowerCase();
        if (t === 'sick' || t === 'ป่วย' || t === 'ลาป่วย') return 'sick';
        if (t === 'personal' || t === 'กิจส่วนตัว' || t === 'ลากิจ' || t === 'ลากิจส่วนตัว') return 'personal';
        if (t === 'maternity' || t === 'คลอดบุตร' || t === 'ลาคลอดบุตร') return 'maternity';
        return t;
    }

    function parseLocalDate(val) {
        if (!val) return null;
        if (val instanceof Date) {
            return isNaN(val.getTime()) ? null : new Date(val.getFullYear(), val.getMonth(), val.getDate());
        }
        const str = String(val).trim();
        const ymd = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (ymd) {
            return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
        }
        const dmy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (dmy) {
            let yr = Number(dmy[3]);
            if (yr >= 2500) yr -= 543;
            return new Date(yr, Number(dmy[2]) - 1, Number(dmy[1]));
        }
        const d = new Date(str);
        return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    function formatYMD(date) {
        if (!date || isNaN(date.getTime())) return '';
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function parseHolidaySet(holidaysStr) {
        const set = new Set();
        const raw = holidaysStr !== undefined ? holidaysStr : (getSettings().holidays || '');
        if (!raw) return set;
        String(raw).split(/[\n,;]+/).forEach(token => {
            const s = token.trim();
            if (!s) return;
            const d = parseLocalDate(s);
            if (d) set.add(formatYMD(d));
        });
        return set;
    }

    // --- Utility ---
    function generateId() {
        return 't' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
    }

    function save(key, data) {
        localStorage.setItem(key, JSON.stringify(data));
        if (key !== KEYS.cloudUrl) {
            triggerCloudSync(); // Trigger sync whenever data changes
        }
    }

    function load(key, defaultValue) {
        const raw = localStorage.getItem(key);
        if (!raw) return typeof defaultValue === 'function' ? defaultValue() : (defaultValue !== undefined ? defaultValue : []);
        try { return JSON.parse(raw); } catch { return typeof defaultValue === 'function' ? defaultValue() : (defaultValue !== undefined ? defaultValue : []); }
    }

    // --- Cloud Sync Mechanism ---
    let syncTimeout = null;
    let isSyncing = false;

    function getCloudUrl() {
        return localStorage.getItem(KEYS.cloudUrl) || window.API_URL || '';
    }

    function setCloudUrl(url) {
        if (url) {
            localStorage.setItem(KEYS.cloudUrl, url.trim());
        } else {
            localStorage.removeItem(KEYS.cloudUrl);
        }
    }

    // Pull data from Cloud into LocalStorage (On app start). Public endpoint — no token needed.
    async function pullFromCloud() {
        const url = getCloudUrl();
        if (!url) return false; // No URL set, work offline

        let timeoutId = null;
        try {
            const controller = new AbortController();
            timeoutId = setTimeout(() => controller.abort(), 20000);

            const token = getSessionToken();
            const fetchUrl = url + '?t=' + Date.now() + (token ? '&token=' + encodeURIComponent(token) : '');

            const response = await fetch(fetchUrl, { signal: controller.signal });

            if (!response.ok) throw new Error('Network error');
            const data = await response.json();

            if (data.teachers && data.settings) {
                // Save directly to localStorage without triggering pushToCloud
                localStorage.setItem(KEYS.teachers, JSON.stringify(data.teachers));
                localStorage.setItem(KEYS.leaveRecords, JSON.stringify(data.leaveRecords || []));
                localStorage.setItem(KEYS.remarks, JSON.stringify(data.remarks || {}));

                // Preserve local leave requests if cloud doesn't send them (for backward compatibility)
                if (data.leaveRequests !== undefined) {
                    localStorage.setItem(KEYS.leaveRequests, JSON.stringify(data.leaveRequests));
                }

                if (data.lateArrivals !== undefined) {
                    localStorage.setItem(KEYS.lateArrivals, JSON.stringify(data.lateArrivals));
                }

                if (data.visitCount !== undefined) {
                    localStorage.setItem('tla_visit_count', data.visitCount.toString());
                }

                // NOTE: data.settings no longer contains adminPin/lateAdminPin — the server
                // strips those before responding. Any previously-cached PIN in localStorage
                // gets overwritten here too, which is intentional: the PIN now only ever
                // lives on the server, checked via the 'login' action below.
                localStorage.setItem(KEYS.settings, JSON.stringify(data.settings));
                return true;
            }
        } catch (error) {
            console.error('Cloud pull failed:', error);
            return false;
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
        }
    }

    // Push all local data to Cloud
    async function pushToCloud() {
        if (!isAdmin() && !isLateAdmin()) { if (window.App && App.hideSyncIndicator) App.hideSyncIndicator(); return false; }

        const url = getCloudUrl();
        if (!url) return false;

        const token = getSessionToken();
        if (!token) {
            if (window.App && App.hideSyncIndicator) App.hideSyncIndicator();
            if (window.App && App.showToast) {
                App.showToast('ยังไม่มีเซสชันสำหรับซิงค์ข้อมูล กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่อีกครั้ง', 'warning');
            }
            return false;
        }

        isSyncing = true;
        const currentTeachers = load(KEYS.teachers, []);
        if (currentTeachers.length === 0) {
            console.warn('Sync aborted: teachers list is empty. Guarding against accidental overwrite.');
            isSyncing = false;
            if (window.App && App.hideSyncIndicator) App.hideSyncIndicator();
            if (window.App && App.showToast) {
                App.showToast('ระงับการซิงค์: ข้อมูลครูในเครื่องว่างเปล่า เพื่อป้องกันข้อมูลสูญหาย', 'warning');
            }
            return false;
        }

        const currentSettings = getSettings();
        currentSettings.lastUpdatedTimestamp = new Date().toISOString();
        localStorage.setItem(KEYS.settings, JSON.stringify(currentSettings));

        // Merge pending PIN changes from RAM only (never written to localStorage)
        const settingsForCloud = { ...currentSettings, ...pendingPinPatch };

        const payload = {
            action: 'sync',
            token: token,
            payload: {
                teachers: currentTeachers,
                leaveRecords: load(KEYS.leaveRecords, []),
                remarks: load(KEYS.remarks, {}),
                leaveRequests: load(KEYS.leaveRequests, []),
                lateArrivals: load(KEYS.lateArrivals, []),
                settings: settingsForCloud
            }
        };

        // ⭐ FIX: ใช้ตัวแปรนี้เก็บผลจริง แทนการสมมติว่าสำเร็จเสมอ
        let success = false;

        let timeoutId = null;
        try {
            const controller = new AbortController();
            timeoutId = setTimeout(() => controller.abort(), 20000);

            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'text/plain;charset=utf-8'
                },
                body: JSON.stringify(payload),
                signal: controller.signal
            });

            if (!response.ok) throw new Error('Network error');
            const result = await response.json();

            if (result.status === 'success') {
                success = true;
                pendingPinPatch = {};
            } else {
                console.error('Cloud push error:', result.message);

                const msg = result.message || '';
                const looksExpired = msg.indexOf('หมดอายุ') !== -1 || msg.toLowerCase().indexOf('unauthorized') !== -1;

                if (looksExpired) {
                    clearSessionStorageAll();
                    if (window.App && App.updateAuthUI) App.updateAuthUI();
                    if (window.App && App.showToast) App.showToast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่เพื่อซิงค์ข้อมูล', 'warning');
                }
            }
        } catch (error) {
            console.error('Cloud push failed:', error);
            success = false;
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
            isSyncing = false;
            if (window.App && App.hideSyncIndicator) App.hideSyncIndicator();
        }

        return success;
    }

    // Debounce push to avoid spamming the cloud API
    function triggerCloudSync() {
        if (!isLateAdmin() && !isAdmin()) {
            return;
        }

        const url = getCloudUrl();
        if (!url) return;

        if (syncTimeout) clearTimeout(syncTimeout);
        syncTimeout = setTimeout(() => {
            pushToCloud();
        }, 2000);
    }

    // Force an immediate sync (for settings page button)
    async function forceSyncToCloud() {
        if (!getCloudUrl()) return false;
        if (syncTimeout) {
            clearTimeout(syncTimeout);
            syncTimeout = null;
        }
        if (window.App && App.showSyncIndicator) App.showSyncIndicator();
        // ⭐ FIX: คืนค่าผลจริงจาก pushToCloud() แทนการ return true ตายตัว
        const success = await pushToCloud();
        return success;
    }

    // --- Auth (Session based + optional 6h PWA persistence) ---
    function hydratePersistedSession() {
        if (sessionStorage.getItem('tla_is_admin') === 'true' || sessionStorage.getItem('tla_is_late_admin') === 'true') {
            return;
        }
        try {
            const raw = localStorage.getItem(PERSISTED_SESSION_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!parsed || !parsed.role || !parsed.expiresAt || Date.now() >= parsed.expiresAt) {
                localStorage.removeItem(PERSISTED_SESSION_KEY);
                return;
            }
            if (parsed.token) sessionStorage.setItem(SESSION_TOKEN_KEY, parsed.token);
            if (parsed.role === 'super_admin') {
                sessionStorage.setItem('tla_is_admin', 'true');
                sessionStorage.removeItem('tla_is_late_admin');
            } else if (parsed.role === 'late_admin') {
                sessionStorage.setItem('tla_is_late_admin', 'true');
                sessionStorage.removeItem('tla_is_admin');
            }
        } catch (e) {
            localStorage.removeItem(PERSISTED_SESSION_KEY);
        }
    }

    function clearSessionStorageAll() {
        sessionStorage.removeItem('tla_is_admin');
        sessionStorage.removeItem('tla_is_late_admin');
        sessionStorage.removeItem(SESSION_TOKEN_KEY);
        localStorage.removeItem(PERSISTED_SESSION_KEY);
    }

    function saveSessionState(role, token, rememberMe) {
        if (token) sessionStorage.setItem(SESSION_TOKEN_KEY, token);
        else sessionStorage.removeItem(SESSION_TOKEN_KEY);

        if (role === 'super_admin') {
            sessionStorage.setItem('tla_is_admin', 'true');
            sessionStorage.removeItem('tla_is_late_admin');
        } else if (role === 'late_admin') {
            sessionStorage.setItem('tla_is_late_admin', 'true');
            sessionStorage.removeItem('tla_is_admin');
        }

        if (rememberMe) {
            localStorage.setItem(PERSISTED_SESSION_KEY, JSON.stringify({
                role: role,
                token: token || '',
                expiresAt: Date.now() + PERSISTED_SESSION_TTL_MS
            }));
        } else {
            localStorage.removeItem(PERSISTED_SESSION_KEY);
        }
    }

    function isAdmin() {
        hydratePersistedSession();
        return sessionStorage.getItem('tla_is_admin') === 'true';
    }

    function isLateAdmin() {
        hydratePersistedSession();
        return sessionStorage.getItem('tla_is_late_admin') === 'true';
    }

    function getSessionToken() {
        hydratePersistedSession();
        return sessionStorage.getItem(SESSION_TOKEN_KEY) || '';
    }

    // Returns { ok: true, role } or { ok: false, reason, message }
    async function login(pin, rememberMe = false) {
        const cleanPin = String(pin || '').replace(/[\s\u200B-\u200D\uFEFF\u00A0]+/g, '');
        const url = getCloudUrl();

        if (!url) {
            const settings = getSettings();
            const correctPin = settings.adminPin ? String(settings.adminPin).trim() : '1234';
            const latePin = settings.lateAdminPin ? String(settings.lateAdminPin).trim() : '4321';

            if (cleanPin === correctPin) {
                saveSessionState('super_admin', '', rememberMe);
                return { ok: true, role: 'super_admin' };
            } else if (cleanPin === latePin) {
                saveSessionState('late_admin', '', rememberMe);
                return { ok: true, role: 'late_admin' };
            }
            return { ok: false, reason: 'invalid_pin', message: 'รหัสผ่าน (PIN) ไม่ถูกต้อง' };
        }

        const attemptLogin = async (targetUrl) => {
            let timeoutId = null;
            try {
                const controller = new AbortController();
                timeoutId = setTimeout(() => controller.abort(), 20000);

                const response = await fetch(targetUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({ action: 'login', pin: cleanPin }),
                    signal: controller.signal
                });

                if (!response.ok) {
                    return { ok: false, reason: 'server_error', message: `เซิร์ฟเวอร์ตอบกลับผิดพลาด (HTTP ${response.status})` };
                }
                const result = await response.json();

                if (result.status === 'success' && result.token) {
                    return { ok: true, role: result.role, token: result.token };
                }
                if (result.status === 'error' && result.message === 'Invalid PIN') {
                    return { ok: false, reason: 'invalid_pin', message: 'รหัสผ่าน (PIN) ไม่ถูกต้อง' };
                }
                return {
                    ok: false,
                    reason: 'server_error',
                    message: `เซิร์ฟเวอร์ตอบกลับผิดปกติ (${result.message || 'ไม่พบ Token'})`
                };
            } catch (error) {
                console.error('Login request failed:', error);
                if (error && error.name === 'AbortError') {
                    return { ok: false, reason: 'timeout', message: 'การเชื่อมต่อใช้เวลานานเกินกำหนด (Timeout) กรุณาลองใหม่อีกครั้ง' };
                }
                return { ok: false, reason: 'network', message: 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาตรวจสอบอินเทอร์เน็ต' };
            } finally {
                if (timeoutId) clearTimeout(timeoutId);
            }
        };

        let res = await attemptLogin(url);
        // Self-heal stale localStorage tla_cloudUrl if it differs from canonical window.API_URL
        if (!res.ok && window.API_URL && url !== window.API_URL) {
            const fallbackRes = await attemptLogin(window.API_URL);
            if (fallbackRes.ok) {
                setCloudUrl(window.API_URL);
                res = fallbackRes;
            }
        }

        if (res.ok && res.token) {
            saveSessionState(res.role, res.token, rememberMe);
            return { ok: true, role: res.role };
        }
        return { ok: false, reason: res.reason, message: res.message };
    }

    // Re-check the admin PIN without disturbing the current session (used for
    // "danger zone" style re-confirmation, e.g. before clearing all leave data).
    // Stays synchronous-callable-as-promise so callers just `await` it.
    async function verifyAdminPin(pin) {
        const url = getCloudUrl();

        if (!url) {
            const settings = getSettings();
            const correctPin = settings.adminPin ? String(settings.adminPin) : '1234';
            return String(pin) === correctPin;
        }

        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 20000);

            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'login', pin: pin }),
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            if (!response.ok) return false;
            const result = await response.json();
            return result.status === 'success' && result.role === 'super_admin';
        } catch (error) {
            console.error('PIN verification failed:', error);
            return false;
        }
    }

    // logout() stays a plain (non-async-awaited) function on purpose: it clears the
    // local session synchronously first, so the UI can update immediately even if the
    // device is offline. Revoking the token on the server is best-effort in the background.
    function logout() {
        const token = getSessionToken();
        const url = getCloudUrl();

        clearSessionStorageAll();

        if (url && token) {
            fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'logout', token: token })
            }).catch(err => console.error('Logout revoke failed (ignored):', err));
        }
    }

    // --- Thai Month Names ---
    const THAI_MONTHS = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const THAI_MONTHS_FULL = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

    function getThaiMonth(m) { return THAI_MONTHS[m] || ''; }
    function getThaiMonthFull(m) { return THAI_MONTHS_FULL[m] || ''; }

    // =====================
    //  TEACHERS CRUD
    // =====================
    function getTeachers() {
        let teachers = load(KEYS.teachers, []);
        let needsSave = false;

        // Fix zero or missing orders, and missing IDs
        teachers.forEach((t, i) => {
            if (!t.id || String(t.id).trim() === '') {
                t.id = generateId();
                needsSave = true;
            }
            if (!t.order || t.order <= 0) {
                t.order = i + 1;
                needsSave = true;
            }
        });

        teachers.sort((a, b) => a.order - b.order);

        if (needsSave) localStorage.setItem(KEYS.teachers, JSON.stringify(teachers));
        return teachers;
    }

    function getSections() {
        const teachers = getTeachers();
        const sections = [...new Set(teachers.map(t => t.section || 'ทั่วไป'))];
        if (!sections.includes('ครูอัตราจ้าง')) {
            sections.push('ครูอัตราจ้าง');
        }
        return sections.sort();
    }

    function addTeacher(name, section, order, gender = '', title = '') {
        const teachers = load(KEYS.teachers, []);
        shiftOrdersFrom(teachers, order);
        const teacher = { id: generateId(), name, section: section || 'ทั่วไป', order, gender, title };
        teachers.push(teacher);
        teachers.sort((a, b) => a.order - b.order);
        save(KEYS.teachers, teachers);
        return teacher;
    }

    function addTeachersBulk(items) {
        const teachers = load(KEYS.teachers, []);
        let nextOrder = teachers.length > 0 ? Math.max(...teachers.map(t => t.order)) + 1 : 1;
        const added = [];
        items.forEach(item => {
            const name = (item.name || '').trim();
            const section = (item.section || 'ทั่วไป').trim();
            if (!name) return;
            const teacher = {
                id: generateId(),
                name,
                section,
                order: nextOrder++,
                gender: item.gender || '',
                title: item.title || ''
            };
            teachers.push(teacher);
            added.push(teacher);
        });
        save(KEYS.teachers, teachers);
        return added;
    }

    function updateTeacher(id, name, section, newOrder, gender = '', title = '') {
        let teachers = load(KEYS.teachers, []);
        const teacher = teachers.find(t => t.id === id);
        if (!teacher) return null;

        teacher.name = name;
        teacher.section = section || 'ทั่วไป';
        teacher.gender = gender;
        teacher.title = title;

        if (newOrder !== undefined && newOrder !== teacher.order) {
            const others = teachers.filter(t => t.id !== id);
            shiftOrdersFrom(others, newOrder);
            teacher.order = newOrder;
            others.push(teacher);
            others.sort((a, b) => a.order - b.order);
            save(KEYS.teachers, others);
            return teacher;
        }

        save(KEYS.teachers, teachers);
        return teacher;
    }

    function resetLineUserId(id) {
        let teachers = load(KEYS.teachers, []);
        const teacher = teachers.find(t => t.id === id);
        if (!teacher) return false;
        teacher.lineUserId = '__RESET__';
        save(KEYS.teachers, teachers);
        return true;
    }

    function deleteTeacher(id) {
        let teachers = load(KEYS.teachers, []);
        teachers = teachers.filter(t => t.id !== id);
        teachers.sort((a, b) => a.order - b.order);
        teachers.forEach((t, i) => t.order = i + 1);
        save(KEYS.teachers, teachers);

        let records = load(KEYS.leaveRecords, []);
        records = records.filter(r => r.teacherId !== id);
        save(KEYS.leaveRecords, records);

        const remarks = load(KEYS.remarks, {});
        delete remarks[id];
        save(KEYS.remarks, remarks);
    }

    function shiftOrdersFrom(teachers, fromOrder) {
        const toShift = teachers.filter(t => t.order >= fromOrder).sort((a, b) => a.order - b.order);
        let cur = fromOrder;
        for (const t of toShift) {
            if (t.order <= cur) {
                t.order = cur + 1;
                cur = t.order;
            } else {
                break;
            }
        }
    }

    function getNextOrder() {
        const teachers = load(KEYS.teachers, []);
        if (teachers.length === 0) return 1;
        return Math.max(...teachers.map(t => t.order)) + 1;
    }

    // =====================
    //  LEAVE RECORDS CRUD
    // =====================
    function getLeaveRecords() {
        let records = load(KEYS.leaveRecords, []);
        let needsSave = false;
        // Migration & Cleanup for corrupted or legacy records
        records = records.filter(r => {
            // Remove corrupted records from the bug
            if (typeof r.teacherId === 'object' || (typeof r.teacherId === 'string' && r.teacherId.includes('{'))) {
                needsSave = true;
                return false;
            }
            if (r.month === null || r.month === undefined) {
                needsSave = true;
                return false;
            }
            if (!r.id) {
                r.id = generateId();
                needsSave = true;
            }
            return true;
        });
        if (needsSave) localStorage.setItem(KEYS.leaveRecords, JSON.stringify(records));
        return records;
    }

    function addLeaveEvent(teacherId, month, year, type, times, days, notes) {
        let records = getLeaveRecords();
        const id = generateId();
        records.push({ id, teacherId, month, year, type, times, days, notes });
        save(KEYS.leaveRecords, records);
        return id;
    }

    function updateLeaveEvent(id, times, days, notes) {
        let records = getLeaveRecords();
        const idx = records.findIndex(r => r.id === id);
        if (idx >= 0) {
            records[idx].times = times;
            records[idx].days = days;
            records[idx].notes = notes;
            save(KEYS.leaveRecords, records);
        }
    }

    function deleteLeaveEvent(id) {
        let records = getLeaveRecords();
        records = records.filter(r => r.id !== id);
        save(KEYS.leaveRecords, records);
    }

    // Get all events for a specific cell (for the modal)
    function getLeaveRecord(teacherId, month, year, type) {
        return getLeaveRecords().filter(r =>
            r.teacherId === teacherId && r.month === month && r.year === year && r.type === type
        );
    }

    function getTeacherLeaveForPeriod(teacherId) {
        const months = getPeriodMonths();
        const records = getLeaveRecords().filter(r => r.teacherId === teacherId);
        const result = {};

        for (const { month, year } of months) {
            const key = `${month}-${year}`;

            const aggregate = (type) => {
                const typeRecords = records.filter(r =>
                    Number(r.month) === month &&
                    toBEYear(r.year) === year &&
                    normalizeLeaveType(r.type) === type
                );
                if (typeRecords.length === 0) return null;

                const sum = typeRecords.reduce((acc, curr) => {
                    acc.times += Number(curr.times) || 0;
                    acc.days += Number(curr.days) || 0;
                    if (curr.notes) {
                        if (acc.notes) acc.notes += ', ' + curr.notes;
                        else acc.notes = curr.notes;
                    }
                    return acc;
                }, { times: 0, days: 0, notes: '' });
                sum.days = Math.round(sum.days * 100) / 100;
                return sum;
            };

            result[key] = {
                sick: aggregate('sick'),
                personal: aggregate('personal')
            };
        }

        return result;
    }

    // =====================
    //  REMARKS
    // =====================
    function getRemarks() {
        return load(KEYS.remarks, {});
    }

    function getRemark(teacherId) {
        return getRemarks()[teacherId] || '';
    }

    function setRemark(teacherId, text) {
        const remarks = getRemarks();
        if (text && text.trim()) {
            remarks[teacherId] = text.trim();
        } else {
            delete remarks[teacherId];
        }
        save(KEYS.remarks, remarks);
    }

    // =====================
    //  SETTINGS
    // =====================
    function getSettings() {
        return load(KEYS.settings, () => ({ ...defaultSettings }));
    }

    function updateSettings(newSettings) {
        const cleanPatch = { ...newSettings };
        if (getCloudUrl()) {
            // Never persist plain-text PINs in localStorage when connected to Cloud
            if (cleanPatch.adminPin !== undefined) {
                pendingPinPatch.adminPin = String(cleanPatch.adminPin);
                delete cleanPatch.adminPin;
            }
            if (cleanPatch.lateAdminPin !== undefined) {
                pendingPinPatch.lateAdminPin = String(cleanPatch.lateAdminPin);
                delete cleanPatch.lateAdminPin;
            }
        }
        const settings = { ...getSettings(), ...cleanPatch };
        delete settings.adminPin;
        delete settings.lateAdminPin;
        if (!getCloudUrl()) {
            if (newSettings.adminPin !== undefined) settings.adminPin = newSettings.adminPin;
            if (newSettings.lateAdminPin !== undefined) settings.lateAdminPin = newSettings.lateAdminPin;
        }
        save(KEYS.settings, settings);
        return settings;
    }

    function getPeriodMonths() {
        const settings = getSettings();
        const startMonth = Number(settings.startMonth) || 10;
        const endMonth = Number(settings.endMonth) || 3;
        const fiscalYear = toBEYear(settings.fiscalYear) || 2569;
        const months = [];

        if (startMonth <= endMonth) {
            for (let m = startMonth; m <= endMonth; m++) {
                months.push({ month: m, year: fiscalYear });
            }
        } else {
            for (let m = startMonth; m <= 12; m++) {
                months.push({ month: m, year: fiscalYear });
            }
            for (let m = 1; m <= endMonth; m++) {
                months.push({ month: m, year: fiscalYear + 1 });
            }
        }

        return months.slice(0, 6);
    }

    // =====================
    //  EXPORT / IMPORT
    // =====================
    function exportData() {
        return JSON.stringify({
            teachers: load(KEYS.teachers, []),
            leaveRecords: load(KEYS.leaveRecords, []),
            remarks: load(KEYS.remarks, {}),
            leaveRequests: load(KEYS.leaveRequests, []),
            lateArrivals: load(KEYS.lateArrivals, []),
            settings: getSettings(),
            exportDate: new Date().toISOString(),
            version: '1.3'
        }, null, 2);
    }

    function importData(jsonString) {
        const data = JSON.parse(jsonString);
        if (data.teachers) localStorage.setItem(KEYS.teachers, JSON.stringify(data.teachers));
        if (data.leaveRecords) localStorage.setItem(KEYS.leaveRecords, JSON.stringify(data.leaveRecords));
        if (data.remarks) localStorage.setItem(KEYS.remarks, JSON.stringify(data.remarks));
        if (data.leaveRequests) localStorage.setItem(KEYS.leaveRequests, JSON.stringify(data.leaveRequests));
        if (data.lateArrivals) localStorage.setItem(KEYS.lateArrivals, JSON.stringify(data.lateArrivals));
        if (data.settings) localStorage.setItem(KEYS.settings, JSON.stringify(data.settings));
        triggerCloudSync(); // Push imported data to cloud
    }

    // =====================
    //  LEAVE REQUESTS (HYBRID)
    // =====================
    function getLeaveRequests() {
        return load(KEYS.leaveRequests, []).filter(r => r.status !== 'deleted');
    }

    function addLeaveRequest(requestData) {
        const requests = getLeaveRequests();
        const newReq = {
            id: generateId(),
            ...requestData,
            status: 'pending', // pending, approved, rejected
            timestamp: new Date().toISOString()
        };
        requests.push(newReq);
        save(KEYS.leaveRequests, requests);

        // ส่งใบลาขึ้น Google Sheets ทันทีแม้จะไม่ใช่ Admin — เป็น public endpoint ไม่ต้องใช้ token
        const url = getCloudUrl();
        if (url) {
            fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'submitRequest',
                    payload: newReq
                })
            }).catch(err => console.error("Cloud submit failed:", err));
        }

        return newReq;
    }

    function updateLeaveRequestStatus(reqId, newStatus) {
        const requests = load(KEYS.leaveRequests, []);
        const req = requests.find(r => r.id === reqId);
        if (req) {
            req.status = newStatus;
            save(KEYS.leaveRequests, requests);
            return true;
        }
        return false;
    }

    function deleteLeaveRequest(reqId) {
        let requests = load(KEYS.leaveRequests, []);
        const req = requests.find(r => r.id === reqId);
        if (req) {
            req.status = 'deleted';
            save(KEYS.leaveRequests, requests);
        }
    }

    function clearCompletedLeaveRequests() {
        let requests = load(KEYS.leaveRequests, []);
        requests.forEach(r => {
            if (r.status === 'approved' || r.status === 'rejected') {
                r.status = 'deleted';
            }
        });
        save(KEYS.leaveRequests, requests);
    }

    // =====================
    //  DEMO DATA
    // =====================
    function loadDemoData() {
        const demoTeachers = [
            { id: 't001', name: 'นายสมชาย ใจดี', section: 'สายชั้น ป.1-3', order: 1 },
            { id: 't002', name: 'นางสาวสมหญิง รักเรียน', section: 'สายชั้น ป.1-3', order: 2 },
            { id: 't003', name: 'นายวิชัย พัฒนา', section: 'สายชั้น ป.4-6', order: 3 },
            { id: 't004', name: 'นางมาลี สุขสันต์', section: 'สายชั้น ป.4-6', order: 4 },
            { id: 't005', name: 'นายประเสริฐ ดีเด่น', section: 'หมวดคณิตศาสตร์', order: 5 },
            { id: 't006', name: 'นางสาวนภา ท้องฟ้า', section: 'หมวดวิทยาศาสตร์', order: 6 },
            { id: 't007', name: 'นายอดุลย์ รักชาติ', section: 'หมวดภาษาต่างประเทศ', order: 7 },
            { id: 't008', name: 'นางพรทิพย์ งามตา', section: 'หมวดภาษาต่างประเทศ', order: 8 },
            { id: 't009', name: 'นายสุรชัย แกร่งกล้า', section: 'ทั่วไป', order: 9 },
            { id: 't010', name: 'นางสาวจิราภรณ์ ศรีสะอาด', section: 'ทั่วไป', order: 10 }
        ];

        localStorage.setItem(KEYS.teachers, JSON.stringify(demoTeachers));
        localStorage.setItem(KEYS.settings, JSON.stringify({ startMonth: 10, endMonth: 3, fiscalYear: 2568, adminPin: '1234' }));

        const demoRecords = [
            { teacherId: 't001', month: 10, year: 2568, type: 'personal', times: 1, days: 2, notes: 'ลาวันที่ 10-11 ต.ค.' },
            { teacherId: 't001', month: 11, year: 2568, type: 'sick', times: 1, days: 1, notes: 'ลาวันที่ 5 พ.ย.' },
            { teacherId: 't002', month: 10, year: 2568, type: 'sick', times: 2, days: 3, notes: 'ลาวันที่ 3-4, 15 ต.ค.' },
            { teacherId: 't002', month: 12, year: 2568, type: 'personal', times: 1, days: 1, notes: 'ลาวันที่ 20 ธ.ค.' },
            { teacherId: 't003', month: 11, year: 2568, type: 'personal', times: 1, days: 1, notes: 'ลาวันที่ 8 พ.ย.' },
            { teacherId: 't003', month: 1, year: 2569, type: 'sick', times: 1, days: 2, notes: 'ลาวันที่ 15-16 ม.ค.' }
        ];

        localStorage.setItem(KEYS.leaveRecords, JSON.stringify(demoRecords));

        const demoRemarks = {
            't004': 'ครูประจำชั้น ป.4/1',
            't009': 'ย้ายมาจาก รร.อื่น'
        };
        localStorage.setItem(KEYS.remarks, JSON.stringify(demoRemarks));

        triggerCloudSync(); // push demo data to cloud
    }

    function hasData() {
        return load(KEYS.teachers, []).length > 0;
    }

    function clearAllData() {
        localStorage.removeItem(KEYS.teachers);
        localStorage.removeItem(KEYS.leaveRecords);
        localStorage.removeItem(KEYS.settings);
        localStorage.removeItem(KEYS.remarks);
        localStorage.removeItem(KEYS.leaveRequests);
        triggerCloudSync(); // sync empty state to cloud
    }

    function clearLeaveData() {
        localStorage.removeItem(KEYS.leaveRecords);
        triggerCloudSync(); // sync empty leave state to cloud
    }
    function clearLateData() {
        localStorage.removeItem(KEYS.lateArrivals);
        triggerCloudSync();
    }

    function importLateData(jsonData) {
        try {
            const data = JSON.parse(jsonData);
            if (Array.isArray(data) && data.every(item => item && typeof item === 'object' && item.teacherId && item.date)) {
                localStorage.setItem(KEYS.lateArrivals, JSON.stringify(data));
                triggerCloudSync();
                return true;
            }
        } catch (e) {
            console.error(e);
        }
        return false;
    }

    // --- Late Arrivals ---
    function getLateArrivals() {
        return load(KEYS.lateArrivals, []);
    }

    function addLateArrival(record) {
        const list = getLateArrivals();
        list.push(record);
        save(KEYS.lateArrivals, list);
    }

    function deleteLateArrival(id) {
        let list = getLateArrivals();
        list = list.filter(r => r.id !== id);
        save(KEYS.lateArrivals, list);
    }

    async function setLeaveNotifyEnabled(enabled) {
        const url = getCloudUrl();
        if (!url) return { status: 'error', message: 'กรุณาตั้งค่า Cloud URL' };

        const token = getSessionToken();
        if (!token) return { status: 'error', message: 'กรุณาเข้าสู่ระบบก่อน' };

        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 55000);

            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                // เปลี่ยน action และส่งค่า enabled ไปด้วย
                body: JSON.stringify({ action: 'setLeaveNotifyEnabled', token: token, enabled: enabled }),
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            if (!response.ok) throw new Error('Network error');
            return await response.json();
        } catch (error) {
            console.error('setLeaveNotifyEnabled failed:', error);
            return { status: 'error', message: 'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้' };
        }
    }

    return {
        isAdmin, isLateAdmin, login, logout, verifyAdminPin,
        getCloudUrl, setCloudUrl, pullFromCloud, forceSyncToCloud, setLeaveNotifyEnabled,
        getTeachers, getSections, addTeacher, addTeachersBulk, updateTeacher, deleteTeacher, resetLineUserId, getNextOrder,
        getLeaveRecords, addLeaveEvent, updateLeaveEvent, getLeaveRecord, getTeacherLeaveForPeriod, deleteLeaveEvent,
        getLeaveRequests, addLeaveRequest, updateLeaveRequestStatus, deleteLeaveRequest, clearCompletedLeaveRequests,
        getRemarks, getRemark, setRemark,
        getSettings, updateSettings, saveSettings: updateSettings, getPeriodMonths,
        getThaiMonth, getThaiMonthFull, THAI_MONTHS, THAI_MONTHS_FULL,
        toBEYear, normalizeLeaveType, parseLocalDate, formatYMD, parseHolidaySet,
        exportData, importData,
        loadDemoData, hasData, clearAllData, clearLeaveData, clearLateData, importLateData, getLateArrivals, addLateArrival, deleteLateArrival
    };
})();
