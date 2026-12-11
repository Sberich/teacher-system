/* ============================================
   Leave Request (Hybrid Form) Manager
   ============================================ */
const LeaveRequest = (() => {
    let datePickerStart = null;
    let datePickerEnd = null;

    function escapeHtml(str) {
        if (!str) return '';
        return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function roundDays(n) {
        return Math.round((Number(n) || 0) * 100) / 100;
    }

    function extractMaxDayFromNotes(notes) {
        if (!notes) return 0;
        const cleaned = String(notes).replace(/ครั้งที่\s*\d+/g, '').replace(/\d+\.\d+/g, '');
        const matches = cleaned.match(/\b([1-9]|[12]\d|3[01])\b/g);
        return matches ? Math.max(...matches.map(Number)) : 0;
    }

    function calcWorkdays(startDateStr, endDateStr, dayPeriod = 'full') {
        const sDate = DataManager.parseLocalDate(startDateStr);
        const eDate = DataManager.parseLocalDate(endDateStr);
        if (!sDate || !eDate || eDate < sDate) return { valid: false, days: 0, workdays: 0 };

        const holidaySet = DataManager.parseHolidaySet();
        let workdays = 0;
        const cur = new Date(sDate);
        while (cur <= eDate) {
            const dow = cur.getDay();
            const ymd = DataManager.formatYMD(cur);
            if (dow !== 0 && dow !== 6 && !holidaySet.has(ymd)) {
                workdays++;
            }
            cur.setDate(cur.getDate() + 1);
        }

        if (workdays === 0) return { valid: true, days: 0, workdays: 0 };
        if (workdays === 1 && (dayPeriod === 'morning' || dayPeriod === 'afternoon')) {
            return { valid: true, days: 0.5, workdays: 1 };
        }
        return { valid: true, days: workdays, workdays: workdays };
    }

    function splitLeaveByMonth(startDateStr, endDateStr, requestedDays) {
        const sDate = DataManager.parseLocalDate(startDateStr);
        const eDate = DataManager.parseLocalDate(endDateStr);
        if (!sDate || !eDate || eDate < sDate) return [];

        const holidaySet = DataManager.parseHolidaySet();
        const buckets = [];
        const bucketMap = {};

        const cur = new Date(sDate);
        while (cur <= eDate) {
            const dow = cur.getDay();
            const ymd = DataManager.formatYMD(cur);
            if (dow !== 0 && dow !== 6 && !holidaySet.has(ymd)) {
                const m = cur.getMonth() + 1;
                const y = cur.getFullYear() + 543;
                const key = `${y}-${m}`;
                if (!bucketMap[key]) {
                    bucketMap[key] = { month: m, year: y, days: 0, firstDay: cur.getDate(), lastDay: cur.getDate() };
                    buckets.push(bucketMap[key]);
                }
                bucketMap[key].days++;
                bucketMap[key].lastDay = cur.getDate();
            }
            cur.setDate(cur.getDate() + 1);
        }

        if (buckets.length === 0) {
            return [{
                month: sDate.getMonth() + 1,
                year: sDate.getFullYear() + 543,
                times: 1,
                days: Number(requestedDays) || 0,
                notes: `${sDate.getDate()} ${DataManager.getThaiMonth(sDate.getMonth() + 1)}`
            }];
        }

        if (buckets.length === 1 && Number(requestedDays) > 0 && Number(requestedDays) < 1) {
            buckets[0].days = Number(requestedDays);
        }

        return buckets.map((b, idx) => {
            const mName = DataManager.getThaiMonth(b.month);
            const note = b.firstDay === b.lastDay ? `${b.firstDay} ${mName}` : `${b.firstDay}-${b.lastDay} ${mName}`;
            return {
                month: b.month,
                year: b.year,
                times: idx === 0 ? 1 : 0,
                days: roundDays(b.days),
                notes: note
            };
        });
    }

    function updateDaysPreview() {
        const startEl = document.getElementById('lr-start-date');
        const endEl = document.getElementById('lr-end-date');
        const periodEl = document.getElementById('lr-day-period');
        const previewEl = document.getElementById('lr-days-preview');
        if (!startEl || !endEl || !previewEl) return;

        const s = startEl.value;
        const e = endEl.value;
        if (!s || !e) {
            previewEl.textContent = 'รอเลือกวันที่...';
            return;
        }

        if (periodEl && s !== e && periodEl.value !== 'full') {
            periodEl.value = 'full';
            if (typeof periodEl.dispatchEvent === 'function' && typeof Event === 'function') {
                periodEl.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
        if (periodEl) {
            const isSingleDay = s === e;
            Array.from(periodEl.options).forEach(opt => {
                if (opt.value !== 'full') opt.disabled = !isSingleDay;
            });
        }

        const res = calcWorkdays(s, e, periodEl ? periodEl.value : 'full');
        if (!res.valid) {
            previewEl.textContent = 'วันที่สิ้นสุดไม่ถูกต้อง';
        } else if (res.days === 0) {
            previewEl.textContent = 'ตรงกับวันหยุดทั้งหมด';
        } else {
            previewEl.innerHTML = `รวม <strong style="color:var(--primary);">${res.days}</strong> วันทำการ`;
        }
    }

    async function init() {
        bindEvents();
        
        // Wait briefly for DataManager to have settings
        setTimeout(initLIFF, 100);
    }

    async function initLIFF() {
        if (!window.liff) return; // LIFF SDK not loaded
        
        const settings = DataManager.getSettings();
        if (!settings || !settings.liffId) return; // No LIFF ID configured

        try {
            await liff.init({ liffId: settings.liffId });
            
            if (liff.isLoggedIn()) {
                const profile = await liff.getProfile();
                const lineUserId = profile.userId;
                
                // Match teacher
                const checkTeacher = () => {
                    const teachers = DataManager.getTeachers();
                    if (teachers.length > 0) {
                        const teacher = teachers.find(t => t.lineUserId === lineUserId);
                        const select = document.getElementById('lr-teacher');
                        
                        if (teacher && select) {
                            // Lock dropdown to this teacher
                            select.value = teacher.id;
                            select.setAttribute('disabled', 'true');
                            select.dispatchEvent(new Event('change'));
                            select.style.backgroundColor = '#f1f5f9';
                            
                            // Add verified badge if not already there
                            if (!document.getElementById('liff-verified-badge')) {
                                const hint = document.createElement('div');
                                hint.id = 'liff-verified-badge';
                                hint.style.fontSize = '0.85rem';
                                hint.style.color = '#10b981'; // Success green
                                hint.style.marginTop = '6px';
                                hint.innerHTML = '<span class="material-icons-round" style="font-size:14px;vertical-align:middle;">verified_user</span> ยืนยันตัวตนผ่าน LINE แล้ว';
                                select.parentNode.appendChild(hint);
                                
                                // Auto-fill contact if available
                                const contactInput = document.getElementById('lr-contact');
                                if (contactInput && !contactInput.value && teacher.lineUserId) {
                                    // Optional: could fill phone number if we stored it, but we only have lineUserId
                                }
                            }
                        } else if (!App.isAdmin()) {
                            // Not an admin, and not linked
                            if (!document.getElementById('liff-verified-badge')) {
                                const hint = document.createElement('div');
                                hint.id = 'liff-verified-badge';
                                hint.style.fontSize = '0.85rem';
                                hint.style.color = '#ef4444'; // Danger red
                                hint.style.marginTop = '6px';
                                hint.innerHTML = '<span class="material-icons-round" style="font-size:14px;vertical-align:middle;">error_outline</span> LINE ของคุณยังไม่ผูกกับข้อมูลครูในระบบ';
                                if(select) select.parentNode.appendChild(hint);
                            }
                        }
                    } else {
                        setTimeout(checkTeacher, 500); // Wait for teachers data to load
                    }
                };
                checkTeacher();
            } else if (liff.isInClient()) {
                // Should not happen normally, but required for first-time consent
                liff.login();
            } else {
                // If not logged in (e.g. on PC browser), just leave the dropdown open for manual selection.
                // No forced login.
            }
        } catch (err) {
            console.error('LIFF Init Error:', err);
        }
    }

    function bindEvents() {
        // Flatpickr — Thai Buddhist Era date picker config
        const fpCommonConfig = {
            locale: "th",
            dateFormat: "Y-m-d",
            altInput: true,
            altFormat: "thai-date",
            allowInput: false,
            clickOpens: true,
            disableMobile: true, // บังคับใช้ Flatpickr แม้บนมือถือ (ไม่ใช้ native picker)
            animate: true,
            formatDate: (date, format, locale) => {
                if (format === "Y-m-d") {
                    const y = date.getFullYear();
                    const m = String(date.getMonth() + 1).padStart(2, '0');
                    const d = String(date.getDate()).padStart(2, '0');
                    return `${y}-${m}-${d}`;
                }
                if (format === "thai-date") {
                    // Display format: แสดงเป็น พ.ศ.
                    const y = date.getFullYear() + 543;
                    const m = DataManager.THAI_MONTHS[date.getMonth() + 1];
                    const d = date.getDate();
                    return `${d} ${m} ${y}`;
                }
                // Fallback to default flatpickr formatter
                return flatpickr.formatDate(date, format);
            },
            onReady: function(selectedDates, dateStr, instance) {
                // แสดงปี พ.ศ. ใน header ของปฏิทิน
                const updateBEYear = () => {
                    const yearEl = instance.currentYearElement;
                    if (yearEl) {
                        const ceYear = instance.currentYear;
                        yearEl.value = ceYear + 543;
                    }
                };
                updateBEYear();
                instance.config.onMonthChange = instance.config.onMonthChange || [];
                instance.config.onMonthChange.push(updateBEYear);
                instance.config.onYearChange = instance.config.onYearChange || [];
                instance.config.onYearChange.push(updateBEYear);
            },
        };

        datePickerStart = flatpickr("#lr-start-date", {
            ...fpCommonConfig,
            onChange: function(selectedDates, dateStr, instance) {
                if (datePickerEnd) {
                    datePickerEnd.set('minDate', dateStr);
                    if (!document.getElementById('lr-end-date').value) {
                        datePickerEnd.setDate(dateStr, false);
                    }
                }
                updateDaysPreview();
            }
        });

        datePickerEnd = flatpickr("#lr-end-date", {
            ...fpCommonConfig,
            onChange: function() {
                updateDaysPreview();
            }
        });

        const dayPeriodEl = document.getElementById('lr-day-period');
        if (dayPeriodEl) {
            dayPeriodEl.addEventListener('change', updateDaysPreview);
        }

        const btnSubmit = document.getElementById('btn-submit-leave-request');
        if (btnSubmit) {
            btnSubmit.addEventListener('click', submitRequest);
        }

        const btnExt = document.getElementById('btn-liff-open-external');
        if (btnExt) {
            btnExt.addEventListener('click', () => {
                const rId = btnExt.getAttribute('data-reqid');
                let targetUrl = window.location.origin + window.location.pathname;
                if (rId) {
                    targetUrl += '?print=' + encodeURIComponent(rId) + '&cb=' + Date.now();
                } else {
                    targetUrl = window.location.href;
                }
                App.showToast('กำลังเปิดเบราว์เซอร์...', 'info');
                if (window.liff && liff.openWindow) {
                    liff.openWindow({ url: targetUrl, external: true });
                } else {
                    window.open(targetUrl, '_blank');
                }
            });
        }

        const btnClear = document.getElementById('btn-clear-requests');
        if (btnClear) {
            btnClear.addEventListener('click', clearRequests);
        }
    }

    function render() {
        // Render Leave Request Form
        const select = document.getElementById('lr-teacher');
        if (select) {
            let html = '<option value="">-- เลือกชื่อผู้ลา --</option>';
            const teachers = DataManager.getTeachers().sort((a, b) => a.order - b.order);
            
            // Group by section
            const grouped = {};
            teachers.forEach(t => {
                const sec = t.section || 'ทั่วไป';
                if (!grouped[sec]) grouped[sec] = [];
                grouped[sec].push(t);
            });
            
            for (const sec in grouped) {
                html += `<optgroup label="${escapeHtml(sec)}">`;
                grouped[sec].forEach(t => {
                    html += `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`;
                });
                html += `</optgroup>`;
            }
            
            select.innerHTML = html;
            if (window.initCrystalDropdowns) window.initCrystalDropdowns();
        }

        // Clear form
        if (document.getElementById('lr-reason')) document.getElementById('lr-reason').value = '';
        if (document.getElementById('lr-contact')) document.getElementById('lr-contact').value = '';
        if (document.getElementById('lr-day-period')) {
            const dp = document.getElementById('lr-day-period');
            dp.value = 'full';
            if (typeof dp.dispatchEvent === 'function' && typeof Event === 'function') {
                dp.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
        if (datePickerStart) datePickerStart.clear();
        if (datePickerEnd) datePickerEnd.clear();
        updateDaysPreview();

        // Render Manage Requests Table (Admin)
        renderManageTable();
    }

    function renderManageTable() {
        const tbody = document.getElementById('manage-requests-tbody');
        if (!tbody) return;

        const requests = DataManager.getLeaveRequests();
        tbody.innerHTML = '';

        if (requests.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 20px; color: var(--text-muted);">ไม่มีรายการคำขอลา</td></tr>';
            return;
        }

        const teachers = DataManager.getTeachers();

        // Sort descending by timestamp
        requests.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).forEach((req, index) => {
            const tr = document.createElement('tr');
            const t = teachers.find(t => t.id === req.teacherId);
            const teacherName = t ? t.name : 'ไม่ทราบชื่อ';

            let statusBadge = '';
            if (req.status === 'pending') statusBadge = '<span style="background:#fef08a;color:#854d0e;padding:4px 8px;border-radius:12px;font-size:0.8rem;font-weight:600;">รอตรวจสอบ</span>';
            else if (req.status === 'approved') statusBadge = '<span style="background:#bbf7d0;color:#166534;padding:4px 8px;border-radius:12px;font-size:0.8rem;font-weight:600;">อนุมัติแล้ว</span>';
            else if (req.status === 'rejected') statusBadge = '<span style="background:#fecaca;color:#991b1b;padding:4px 8px;border-radius:12px;font-size:0.8rem;font-weight:600;">ยกเลิกแล้ว</span>';

            const startDate = DataManager.parseLocalDate(req.startDate) || new Date(req.startDate);
            const endDate = DataManager.parseLocalDate(req.endDate) || new Date(req.endDate);
            const startStr = startDate.getDate() + ' ' + DataManager.THAI_MONTHS[startDate.getMonth() + 1] + ' ' + (startDate.getFullYear() + 543).toString().slice(2);
            const endStr = endDate.getDate() + ' ' + DataManager.THAI_MONTHS[endDate.getMonth() + 1] + ' ' + (endDate.getFullYear() + 543).toString().slice(2);
            
            const dateStr = startDate.getTime() === endDate.getTime() ? startStr : startStr + ' - ' + endStr;

            tr.innerHTML = `
                <td style="text-align:center;">${index + 1}</td>
                <td>${teacherName}</td>
                <td>${req.type}</td>
                <td>${dateStr}</td>
                <td>${statusBadge}</td>
                <td style="text-align:right;">
                    <button class="btn-icon" title="พิมพ์ใบลา" onclick="LeaveRequest.printForm('${req.id}')" style="color:var(--primary);"><span class="material-icons-round">print</span></button>
                    ${req.status === 'pending' ? `
                    <button class="btn-icon admin-only" title="อนุมัติ (บันทึกลงสถิติ)" onclick="LeaveRequest.approveRequest('${req.id}')" style="color:#10b981;"><span class="material-icons-round">check_circle</span></button>
                    <button class="btn-icon admin-only" title="ยกเลิก/ลบทิ้ง" onclick="LeaveRequest.rejectRequest('${req.id}')" style="color:#f59e0b;"><span class="material-icons-round">cancel</span></button>
                    ` : `
                    <button class="btn-icon admin-only" title="ลบรายการนี้" onclick="LeaveRequest.deleteRequest('${req.id}')" style="color:#ef4444;"><span class="material-icons-round">delete</span></button>
                    `}
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    async function submitRequest() {
        const teacherId = document.getElementById('lr-teacher').value;
        const type = document.getElementById('lr-type').value;
        const reason = document.getElementById('lr-reason').value;
        const startDate = document.getElementById('lr-start-date').value;
        const endDate = document.getElementById('lr-end-date').value;
        const contact = document.getElementById('lr-contact').value;

        if (!teacherId || !reason || !startDate || !endDate || !contact) {
            App.showToast('กรุณากรอกข้อมูลให้ครบถ้วน', 'warning');
            return;
        }

        const dayPeriodEl = document.getElementById('lr-day-period');
        const dayPeriod = dayPeriodEl ? dayPeriodEl.value : 'full';
        const calc = calcWorkdays(startDate, endDate, dayPeriod);

        if (!calc.valid) {
            App.showToast('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มต้น', 'warning');
            return;
        }

        if (calc.days === 0) {
            App.showToast('ช่วงเวลาที่เลือกตรงกับวันหยุดทั้งหมด', 'warning');
            return;
        }

        if (startDate !== endDate && dayPeriod !== 'full') {
            App.showToast('การลาครึ่งวันเลือกได้เฉพาะลาวันเดียวเท่านั้น', 'warning');
            return;
        }

        let finalReason = reason.trim();
        if (calc.days === 0.5) {
            const periodTag = dayPeriod === 'morning' ? 'ครึ่งวันเช้า' : 'ครึ่งวันบ่าย';
            if (!finalReason.includes(periodTag)) {
                finalReason = `${finalReason} (${periodTag})`;
            }
        }

        const reqData = {
            teacherId, type, reason: finalReason, startDate, endDate, contact, days: calc.days, dayPeriod
        };

        const btnSubmit = document.getElementById('btn-submit-leave-request');
        if (btnSubmit) {
            btnSubmit.disabled = true;
        }

        // FIRE AND FORGET - Do not await to prevent UI hanging
        let newReq = DataManager.addLeaveRequest(reqData);

        App.showToast('ยื่นคำขอลาสำเร็จ', 'success');

        if (btnSubmit) {
            btnSubmit.disabled = false;
        }

        // Open Print view automatically (Original Behavior)
        printForm(newReq.id);

        document.getElementById('lr-reason').value = '';
        render();
    }

    function printForm(reqId, isRetry = false) {
        const requests = DataManager.getLeaveRequests();
        let req = requests.find(r => r.id === reqId);
        
        // If not found OR if reason is blanked out (meaning we need the secret link data), fetch it!
        if (!req || !req.reason || req.reason.trim() === '') {
            if (!isRetry) {
                App.showToast('กำลังเบิกข้อมูลใบลาลับ...', 'info');
                
                const cloudUrl = DataManager.getCloudUrl();
                if (cloudUrl) {
                    const fetchUrl = `${cloudUrl}?action=get_single&id=${encodeURIComponent(reqId)}`;
                    fetch(fetchUrl)
                        .then(r => r.json())
                        .then(res => {
                            if (res.status === 'success' && res.data) {
                                // Add to local requests temporarily just for printing
                                const idx = requests.findIndex(r => r.id === reqId);
                                if (idx > -1) requests[idx] = res.data;
                                else requests.push(res.data);
                                printForm(reqId, true);
                            } else {
                                App.showToast('ไม่พบข้อมูลใบลา (ID: ' + reqId + ')', 'error');
                            }
                        })
                        .catch(() => {
                            App.showToast('เชื่อมต่อฐานข้อมูลล้มเหลว', 'error');
                        });
                    return;
                }
            } else {
                if (!req) {
                    App.showToast('ไม่พบข้อมูลใบลา (ID: ' + reqId + ')', 'error');
                    return;
                }
            }
        }

        const teachers = DataManager.getTeachers();
        const t = teachers.find(t => t.id === req.teacherId);
        if (!t) {
            App.showToast('ไม่พบข้อมูลผู้ลาในฐานข้อมูล', 'error');
            return;
        }

        const settings = DataManager.getSettings();

        // Populate print form
        document.getElementById('print-date').textContent = new Date().getDate();
        document.getElementById('print-month').textContent = DataManager.THAI_MONTHS_FULL[new Date().getMonth() + 1];
        document.getElementById('print-year').textContent = new Date().getFullYear() + 543;

        document.getElementById('print-subject').textContent = `ขอลา${req.type === 'ป่วย' ? 'ป่วย' : req.type === 'กิจส่วนตัว' ? 'ลากิจส่วนตัว' : 'คลอดบุตร'}`;
        document.getElementById('print-name').textContent = t.name;
        document.getElementById('print-position').textContent = t.title || '...................';
        
        // Populate settings (School Name, Director Name, etc.)
        if (settings.schoolName) {
            document.getElementById('print-location').textContent = `โรงเรียน${settings.schoolName}`;
            document.getElementById('print-director').textContent = `ผู้อำนวยการโรงเรียน${settings.schoolName}`;
            document.getElementById('print-director-pos').textContent = `ผู้อำนวยการโรงเรียน${settings.schoolName}`;
        }
        if (settings.directorName) {
            document.getElementById('print-director-name').textContent = settings.directorName;
        }
        if (settings.hrName) {
            document.getElementById('print-hr-name').textContent = settings.hrName;
        }
        if (settings.deputyName) {
            document.getElementById('print-deputy-name').textContent = settings.deputyName;
        }
        
        // Reset checkboxes
        document.getElementById('print-cb-sick').textContent = '☐';
        document.getElementById('print-cb-personal').textContent = '☐';
        document.getElementById('print-cb-maternity').textContent = '☐';
        if (req.type === 'ป่วย') document.getElementById('print-cb-sick').textContent = '☑';
        if (req.type === 'กิจส่วนตัว') document.getElementById('print-cb-personal').textContent = '☑';
        if (req.type === 'คลอดบุตร') document.getElementById('print-cb-maternity').textContent = '☑';

        document.getElementById('print-reason').textContent = req.reason;

        const sD = DataManager.parseLocalDate(req.startDate) || new Date(req.startDate);
        const eD = DataManager.parseLocalDate(req.endDate) || new Date(req.endDate);
        document.getElementById('print-start-d').textContent = sD.getDate();
        document.getElementById('print-start-m').textContent = DataManager.THAI_MONTHS_FULL[sD.getMonth() + 1];
        document.getElementById('print-start-y').textContent = sD.getFullYear() + 543;
        
        document.getElementById('print-end-d').textContent = eD.getDate();
        document.getElementById('print-end-m').textContent = DataManager.THAI_MONTHS_FULL[eD.getMonth() + 1];
        document.getElementById('print-end-y').textContent = eD.getFullYear() + 543;
        document.getElementById('print-days').textContent = req.days;
        
        document.getElementById('print-contact').textContent = req.contact;
        document.getElementById('print-sign-name').textContent = t.name;

        // Calculate past leave in current period accurately
        const records = DataManager.getLeaveRecords();
        const periodMonths = DataManager.getPeriodMonths();
        let pastSick = 0, pastSickCount = 0;
        let pastPers = 0, pastPersCount = 0;
        let pastMat = 0, pastMatCount = 0;
        let lastLeave = null;
        let lastScore = -1;

        records.forEach((r, idx) => {
            if (r.teacherId !== req.teacherId) return;
            if (!((Number(r.days) || 0) > 0 || (Number(r.times) || 0) > 0)) return;

            const rYear = DataManager.toBEYear(r.year);
            const rMonth = Number(r.month) || 1;
            const nType = DataManager.normalizeLeaveType(r.type);
            const rTimes = (r.times !== undefined && r.times !== null && r.times !== '') ? Number(r.times) : 1;
            const rDays = Number(r.days) || 0;

            const isInPeriod = periodMonths.some(pm => pm.month === rMonth && pm.year === rYear);
            if (isInPeriod) {
                if (nType === 'sick') { pastSick += rDays; pastSickCount += rTimes; }
                if (nType === 'personal') { pastPers += rDays; pastPersCount += rTimes; }
                if (nType === 'maternity') { pastMat += rDays; pastMatCount += rTimes; }
            }

            const maxDay = extractMaxDayFromNotes(r.notes) || 1;
            const score = rYear * 100000 + rMonth * 1000 + maxDay * 10 + (idx % 10);
            if (!lastLeave || score > lastScore) {
                lastScore = score;
                lastLeave = { ...r, normType: nType };
            }
        });

        // Last leave details
        document.getElementById('print-last-cb-sick').textContent = '☐';
        document.getElementById('print-last-cb-personal').textContent = '☐';
        document.getElementById('print-last-cb-maternity').textContent = '☐';
        document.getElementById('print-last-start').textContent = '.......................................';
        document.getElementById('print-last-days').textContent = '........';

        if (lastLeave) {
            if (lastLeave.normType === 'sick') document.getElementById('print-last-cb-sick').textContent = '☑';
            if (lastLeave.normType === 'personal') document.getElementById('print-last-cb-personal').textContent = '☑';
            if (lastLeave.normType === 'maternity') document.getElementById('print-last-cb-maternity').textContent = '☑';
            
            document.getElementById('print-last-start').textContent = lastLeave.notes || '(ดูในสถิติ)';
            document.getElementById('print-last-days').textContent = lastLeave.days;
        }

        // Adjust past stats ONLY for portion of this request that falls inside current periodMonths
        const reqNormType = DataManager.normalizeLeaveType(req.type);
        let reqDaysInPeriod = 0;
        let reqTimesInPeriod = 0;
        if (req.status === 'approved') {
            const parts = splitLeaveByMonth(req.startDate, req.endDate, req.days);
            parts.forEach(p => {
                if (periodMonths.some(pm => pm.month === p.month && pm.year === p.year)) {
                    reqDaysInPeriod += p.days;
                    reqTimesInPeriod += p.times;
                }
            });
        }

        const dPastSick = roundDays(Math.max(0, reqNormType === 'sick' ? pastSick - reqDaysInPeriod : pastSick));
        const dPastSickC = Math.max(0, reqNormType === 'sick' ? pastSickCount - reqTimesInPeriod : pastSickCount);
        const dPastPers = roundDays(Math.max(0, reqNormType === 'personal' ? pastPers - reqDaysInPeriod : pastPers));
        const dPastPersC = Math.max(0, reqNormType === 'personal' ? pastPersCount - reqTimesInPeriod : pastPersCount);
        const dPastMat = roundDays(Math.max(0, reqNormType === 'maternity' ? pastMat - reqDaysInPeriod : pastMat));
        const dPastMatC = Math.max(0, reqNormType === 'maternity' ? pastMatCount - reqTimesInPeriod : pastMatCount);

        const reqDaysNum = roundDays(req.days);

        // Stats Table (Format: Count/Days)
        document.getElementById('print-stat-sick-past').textContent = dPastSick > 0 ? `${dPastSickC}/${dPastSick}` : '-';
        document.getElementById('print-stat-pers-past').textContent = dPastPers > 0 ? `${dPastPersC}/${dPastPers}` : '-';
        document.getElementById('print-stat-mat-past').textContent = dPastMat > 0 ? `${dPastMatC}/${dPastMat}` : '-';

        document.getElementById('print-stat-sick-now').textContent = reqNormType === 'sick' ? `1/${reqDaysNum}` : '-';
        document.getElementById('print-stat-pers-now').textContent = reqNormType === 'personal' ? `1/${reqDaysNum}` : '-';
        document.getElementById('print-stat-mat-now').textContent = reqNormType === 'maternity' ? `1/${reqDaysNum}` : '-';

        document.getElementById('print-stat-sick-total').textContent = reqNormType === 'sick' ? `${dPastSickC + 1}/${roundDays(dPastSick + reqDaysNum)}` : (dPastSick > 0 ? `${dPastSickC}/${dPastSick}` : '-');
        document.getElementById('print-stat-pers-total').textContent = reqNormType === 'personal' ? `${dPastPersC + 1}/${roundDays(dPastPers + reqDaysNum)}` : (dPastPers > 0 ? `${dPastPersC}/${dPastPers}` : '-');
        document.getElementById('print-stat-mat-total').textContent = reqNormType === 'maternity' ? `${dPastMatC + 1}/${roundDays(dPastMat + reqDaysNum)}` : (dPastMat > 0 ? `${dPastMatC}/${dPastMat}` : '-');

        // Check if in LINE LIFF app to prevent window.print() hanging
        if (typeof liff !== 'undefined' && liff.isInClient && liff.isInClient()) {
            const btnExt = document.getElementById('btn-liff-open-external');
            if (btnExt) btnExt.setAttribute('data-reqid', reqId);
            if (window.App && App.showModal) App.showModal('liff-pdf-guide-modal');
        } else {
            const originalTitle = document.title;
            document.title = ' ';
            window.print();
            setTimeout(() => {
                document.title = originalTitle;
            }, 1000);
        }
    }

    function approveRequest(reqId) {
        if(!DataManager.isAdmin()) return;
        
        App.confirm('ต้องการอนุมัติและบันทึกสถิติการลานี้ใช่หรือไม่?', () => {
            const requests = DataManager.getLeaveRequests();
            const req = requests.find(r => r.id === reqId);
            if (!req) return;

            const eType = DataManager.normalizeLeaveType(req.type) || 'personal';
            const monthlyParts = splitLeaveByMonth(req.startDate, req.endDate, req.days);

            monthlyParts.forEach(part => {
                DataManager.addLeaveEvent(
                    req.teacherId,
                    part.month,
                    part.year,
                    eType,
                    part.times,
                    part.days,
                    part.notes
                );
            });
            DataManager.updateLeaveRequestStatus(reqId, 'approved');
            
            App.showToast('อนุมัติและบันทึกสถิติเรียบร้อย', 'success');
            renderManageTable();
        });
    }

    function rejectRequest(reqId) {
        if(!DataManager.isAdmin()) return;
        
        App.confirm('ต้องการยกเลิกคำขอลานี้ใช่หรือไม่?', () => {
            DataManager.updateLeaveRequestStatus(reqId, 'rejected');
            App.showToast('ยกเลิกคำขอลาแล้ว', 'info');
            renderManageTable();
        });
    }

    function clearRequests() {
        if(!DataManager.isAdmin()) return;

        App.confirm('ต้องการล้างรายการที่อนุมัติ/ยกเลิกแล้วออกจากตารางใช่หรือไม่?', () => {
            DataManager.clearCompletedLeaveRequests();
            renderManageTable();
        });
    }

    function deleteRequest(reqId) {
        if(!DataManager.isAdmin()) return;

        App.confirm('ต้องการลบรายการคำขอลานี้ออกจากระบบใช่หรือไม่?', () => {
            DataManager.deleteLeaveRequest(reqId);
            App.showToast('ลบรายการคำขอลาแล้ว', 'info');
            renderManageTable();
        });
    }

    return {
        init, render, printForm, approveRequest, rejectRequest, deleteRequest
    };
})();
