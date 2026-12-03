/* ============================================
   Calendar — Monthly Leave Calendar View
   ============================================ */
const Calendar = (() => {
    let currentMonth = new Date().getMonth() + 1; // 1-12
    let currentYear = new Date().getFullYear() + 543; // Buddhist Era

    function init() {
        document.getElementById('cal-prev').addEventListener('click', () => {
            currentMonth--;
            if (currentMonth < 1) { currentMonth = 12; currentYear--; }
            render();
        });

        document.getElementById('cal-next').addEventListener('click', () => {
            currentMonth++;
            if (currentMonth > 12) { currentMonth = 1; currentYear++; }
            render();
        });
    }

    function render() {
        document.getElementById('cal-month-label').textContent =
            `${DataManager.getThaiMonthFull(currentMonth)} ${currentYear}`;
        renderGrid();
    }

    function renderGrid() {
        const container = document.getElementById('calendar-grid');
        const detail = document.getElementById('calendar-detail');

        // CE year for Date calculations
        const ceYear = currentYear - 543;
        const firstDay = new Date(ceYear, currentMonth - 1, 1).getDay(); // 0=Sun
        const daysInMonth = new Date(ceYear, currentMonth, 0).getDate();
        const today = new Date();
        const isCurrentMonth = today.getFullYear() === ceYear && today.getMonth() + 1 === currentMonth;
        const todayDate = today.getDate();

        // 1. Get Leave Requests (New System)
        const requests = DataManager.getLeaveRequests().filter(r => r.status === 'approved' || r.status === 'pending');
        const teachers = DataManager.getTeachers();

        const holidaySet = DataManager.parseHolidaySet();
        const dateMap = {};
        requests.forEach(req => {
            const teacher = teachers.find(t => t.id === req.teacherId);
            if (!teacher) return;
            
            const start = DataManager.parseLocalDate(req.startDate);
            const end = DataManager.parseLocalDate(req.endDate);
            
            if (!start || !end) return;
            
            const nType = DataManager.normalizeLeaveType(req.type) || 'personal';
            let curr = new Date(start);
            while (curr <= end) {
                if (curr.getFullYear() === ceYear && (curr.getMonth() + 1) === currentMonth) {
                    const d = curr.getDate();
                    const dayOfWeek = curr.getDay();
                    const ymd = DataManager.formatYMD(curr);
                    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !holidaySet.has(ymd)) {
                        if (!dateMap[d]) dateMap[d] = [];
                        if (!dateMap[d].find(item => item.teacher.id === teacher.id && item.type === nType)) {
                            dateMap[d].push({ teacher, type: nType, req: req });
                        }
                    }
                }
                curr.setDate(curr.getDate() + 1);
            }
        });

        // 2. Get Leave Records (Manual Table Entry / Approved records)
        const records = DataManager.getLeaveRecords().filter(r =>
            Number(r.month) === currentMonth && DataManager.toBEYear(r.year) === currentYear
        );

        records.forEach(r => {
            const teacher = teachers.find(t => t.id === r.teacherId);
            if (!teacher) return;
            const nType = DataManager.normalizeLeaveType(r.type) || 'personal';
            const dates = extractDates(r.notes, daysInMonth, ceYear, currentMonth, holidaySet);
            dates.forEach(d => {
                if (!dateMap[d]) dateMap[d] = [];
                if (!dateMap[d].find(item => item.teacher.id === teacher.id && item.type === nType)) {
                    dateMap[d].push({ teacher, type: nType, record: r });
                }
            });
        });

        // Day name headers
        const dayNames = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
        let html = '<div class="cal-header-row">';
        dayNames.forEach((d, i) => {
            html += `<div class="cal-day-name ${i === 0 || i === 6 ? 'weekend' : ''}">${d}</div>`;
        });
        html += '</div><div class="cal-body">';

        // Empty cells
        for (let i = 0; i < firstDay; i++) {
            html += '<div class="cal-cell empty"></div>';
        }

        // Day cells
        for (let d = 1; d <= daysInMonth; d++) {
            const dow = (firstDay + d - 1) % 7;
            const isWeekend = dow === 0 || dow === 6;
            const events = dateMap[d] || [];
            const hasEvents = events.length > 0;
            const isToday = isCurrentMonth && d === todayDate;

            html += `<div class="cal-cell ${isWeekend ? 'weekend' : ''} ${hasEvents ? 'has-events' : ''} ${isToday ? 'today' : ''}" data-date="${d}">`;
            html += `<span class="cal-date">${d}</span>`;

            if (hasEvents) {
                html += '<div class="cal-dots">';
                const types = [...new Set(events.map(e => e.type))];
                types.forEach(type => {
                    html += `<span class="cal-dot type-${type}"></span>`;
                });
                html += '</div>';
                html += `<span class="cal-count">${events.length}</span>`;
            }
            html += '</div>';
        }

        html += '</div>';
        container.innerHTML = html;

        // Default detail
        detail.innerHTML = `
            <div class="cal-detail-placeholder">
                <span class="material-icons-round">touch_app</span>
                <p>แตะวันที่เพื่อดูรายละเอียด</p>
            </div>`;

        // Click handlers
        container.querySelectorAll('.cal-cell:not(.empty)').forEach(cell => {
            cell.addEventListener('click', () => {
                container.querySelectorAll('.cal-cell').forEach(c => c.classList.remove('selected'));
                cell.classList.add('selected');
                showDetail(parseInt(cell.dataset.date), dateMap);
            });
        });
    }

    function showDetail(date, dateMap) {
        const detail = document.getElementById('calendar-detail');
        const events = dateMap[date] || [];

        const typeLabels = { personal: 'ลากิจ', sick: 'ลาป่วย', maternity: 'ลาคลอด', other: 'อื่นๆ' };
        const typeIcons = { personal: 'person', sick: 'sick', maternity: 'child_care', other: 'more_horiz' };

        if (events.length === 0) {
            detail.innerHTML = `
                <div class="cal-detail-empty">
                    <span class="material-icons-round" style="font-size:36px;opacity:0.3;margin-bottom:8px;">event_available</span>
                    <p style="font-weight:600;">${date} ${DataManager.getThaiMonthFull(currentMonth)} ${currentYear}</p>
                    <p style="color:var(--text-muted);font-size:0.85rem;margin-top:4px;">ไม่มีคนลาวันนี้</p>
                </div>`;
            return;
        }

        let html = `
            <div class="cal-detail-header">
                <h4>${date} ${DataManager.getThaiMonthFull(currentMonth)} ${currentYear}</h4>
                <span class="badge">${events.length} คน</span>
            </div>
            <div class="cal-detail-list">`;

        events.forEach(e => {
            html += `
                <div class="cal-detail-item type-${e.type}">
                    <span class="material-icons-round">${typeIcons[e.type]}</span>
                    <div class="cal-detail-info">
                        <span class="cal-detail-name">${e.teacher.name}</span>
                        <span class="cal-detail-type">${typeLabels[e.type]}</span>
                    </div>
                </div>`;
        });

        html += '</div>';
        detail.innerHTML = html;
    }

    function extractDates(notes, maxDay, ceYear, month, holidaySet) {
        if (!notes) return [];
        const dates = [];
        // ตัดส่วนที่ไม่ใช่วันที่ออกก่อน เช่น ครั้งที่ 2, 0.5 วัน, เวลา 08.30-12.00, ป.1-3
        const cleaned = String(notes)
            .replace(/ครั้งที่\s*\d+/g, ' ')
            .replace(/ป\.\s*\d+(?:\s*-\s*\d+)?/g, ' ')
            .replace(/ม\.\s*\d+(?:\s*-\s*\d+)?/g, ' ')
            .replace(/\d+\s*\.\s*\d+/g, ' ')
            .replace(/\d{1,2}:\d{2}(?:\s*-\s*\d{1,2}:\d{2})?/g, ' ')
            .replace(/รวม\s*\d+\s*วัน/g, ' ');

        const regex = /(?:^|[^\d])(\d{1,2})\s*(?:-\s*(\d{1,2}))?(?=[^\d]|$)/g;
        let match;
        while ((match = regex.exec(cleaned)) !== null) {
            const start = parseInt(match[1], 10);
            const end = match[2] ? parseInt(match[2], 10) : start;
            if (start >= 1 && start <= maxDay && end >= start && end <= maxDay) {
                for (let d = start; d <= end; d++) {
                    if (ceYear && month) {
                        const dt = new Date(ceYear, month - 1, d);
                        const dow = dt.getDay();
                        if (dow === 0 || dow === 6) continue;
                        if (holidaySet && holidaySet.has(DataManager.formatYMD(dt))) continue;
                    }
                    if (!dates.includes(d)) dates.push(d);
                }
            }
        }
        return dates;
    }

    return { init, render };
})();
