/* ============================================
   Dashboard — Summary Statistics & Charts
   (Only ลากิจ and ลาป่วย — no อื่นๆ)
   ============================================ */
const Dashboard = (() => {
    let monthlyChart = null;
    let sectionChart = null;
    let pieChart = null;
    let genderChart = null;
    let titleChart = null;
    let positionChart = null;

    function init() {
        Chart.defaults.font.family = "'Prompt', sans-serif";
        if (typeof ChartDataLabels !== 'undefined') {
            Chart.register(ChartDataLabels);
            Chart.defaults.set('plugins.datalabels', {
                color: '#ffffff',
                font: { family: "'Prompt', sans-serif", weight: 'bold', size: 12 },
                anchor: 'end',
                align: 'top',
                offset: 2,
                formatter: function(value) { return value > 0 ? value : ''; }
            });
        }
    }

    function render() {
        renderCards();
        renderMonthlyChart();
        renderSectionChart();
        renderPieChart();
        renderGenderChart();
        renderTitleChart();
        renderPositionChart();
    }

    function renderCards() {
        const teachers = DataManager.getTeachers();
        const records = DataManager.getLeaveRecords();
        const months = DataManager.getPeriodMonths();

        const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
        const periodRecords = records.filter(r =>
            months.some(m => m.month === Number(r.month) && m.year === DataManager.toBEYear(r.year))
        );

        const personalRecs = periodRecords.filter(r => DataManager.normalizeLeaveType(r.type) === 'personal');
        const sickRecs = periodRecords.filter(r => DataManager.normalizeLeaveType(r.type) === 'sick');

        const totalPersonal = r2(personalRecs.reduce((s, r) => s + (Number(r.days) || 0), 0));
        const totalSick = r2(sickRecs.reduce((s, r) => s + (Number(r.days) || 0), 0));
        const totalAll = r2(totalPersonal + totalSick);

        const timesPersonal = personalRecs.reduce((s, r) => s + (Number(r.times) || 0), 0);
        const timesSick = sickRecs.reduce((s, r) => s + (Number(r.times) || 0), 0);
        const timesAll = timesPersonal + timesSick;

        const container = document.getElementById('dashboard-cards');
        container.innerHTML = `
            <div class="stat-card card-total">
                <div class="stat-icon"><span class="material-icons-round">people</span></div>
                <div class="stat-info">
                    <div class="stat-label">จำนวนครูทั้งหมด</div>
                    <div class="stat-value">${teachers.length}<span class="stat-unit">คน</span></div>
                    <div class="stat-sub">บุคลากรในระบบ</div>
                </div>
            </div>
            <div class="stat-card card-all">
                <div class="stat-icon"><span class="material-icons-round">summarize</span></div>
                <div class="stat-info">
                    <div class="stat-label">รวมทุกประเภท</div>
                    <div class="stat-value">${totalAll}<span class="stat-unit">วัน</span></div>
                    <div class="stat-sub">${timesAll} ครั้ง</div>
                </div>
            </div>
            <div class="stat-card card-sick">
                <div class="stat-icon"><span class="material-icons-round">local_hospital</span></div>
                <div class="stat-info">
                    <div class="stat-label">ลาป่วย</div>
                    <div class="stat-value">${totalSick}<span class="stat-unit">วัน</span></div>
                    <div class="stat-sub">${timesSick} ครั้ง</div>
                </div>
            </div>
            <div class="stat-card card-personal">
                <div class="stat-icon"><span class="material-icons-round">event_note</span></div>
                <div class="stat-info">
                    <div class="stat-label">ลากิจส่วนตัว</div>
                    <div class="stat-value">${totalPersonal}<span class="stat-unit">วัน</span></div>
                    <div class="stat-sub">${timesPersonal} ครั้ง</div>
                </div>
            </div>
        `;
    }

    function renderMonthlyChart() {
        const canvas = document.getElementById('chart-monthly');
        if (!canvas) return;

        const months = DataManager.getPeriodMonths();
        const records = DataManager.getLeaveRecords();

        const labels = months.map(m => `${DataManager.getThaiMonth(m.month)} ${m.year}`);

        const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
        const personalData = months.map(m =>
            r2(records.filter(r => Number(r.month) === m.month && DataManager.toBEYear(r.year) === m.year && DataManager.normalizeLeaveType(r.type) === 'personal')
                .reduce((s, r) => s + (Number(r.days) || 0), 0))
        );
        const sickData = months.map(m =>
            r2(records.filter(r => Number(r.month) === m.month && DataManager.toBEYear(r.year) === m.year && DataManager.normalizeLeaveType(r.type) === 'sick')
                .reduce((s, r) => s + (Number(r.days) || 0), 0))
        );

        if (monthlyChart) monthlyChart.destroy();

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDark ? '#cbd5e1' : '#334155';
        const mutedColor = isDark ? '#94a3b8' : '#64748b';
        const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';

        monthlyChart = new Chart(canvas, {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    {
                        label: 'ลาป่วย (วัน)',
                        data: sickData,
                        backgroundColor: 'rgba(239, 68, 68, 0.85)',
                        borderColor: 'rgba(239, 68, 68, 1)',
                        borderWidth: 0,
                        borderRadius: { topLeft: 6, topRight: 6 },
                        maxBarThickness: 26
                    },
                    {
                        label: 'ลากิจ (วัน)',
                        data: personalData,
                        backgroundColor: 'rgba(245, 158, 11, 0.85)',
                        borderColor: 'rgba(245, 158, 11, 1)',
                        borderWidth: 0,
                        borderRadius: { topLeft: 6, topRight: 6 },
                        maxBarThickness: 26
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: { top: 8, right: 6, left: 2, bottom: 2 }
                },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: {
                            color: textColor,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            boxWidth: 8,
                            boxHeight: 8,
                            font: { family: "'Prompt', sans-serif", size: 12, weight: '500' },
                            padding: 14
                        }
                    },
                    tooltip: {
                        titleFont: { family: "'Prompt', sans-serif", weight: '600' },
                        bodyFont: { family: "'Prompt', sans-serif" },
                        padding: 10,
                        cornerRadius: 8
                    },
                    datalabels: {
                        display: true,
                        color: textColor,
                        anchor: 'end',
                        align: 'top',
                        offset: 2,
                        clamp: true,
                        font: { family: "'Prompt', sans-serif", size: 11, weight: '600' },
                        formatter: (val) => val > 0 ? val : ''
                    }
                },
                scales: {
                    x: {
                        ticks: {
                            color: mutedColor,
                            font: { family: "'Prompt', sans-serif", size: 11 },
                            maxRotation: 35,
                            minRotation: 0,
                            autoSkip: false
                        },
                        grid: { display: false },
                        border: { color: gridColor }
                    },
                    y: {
                        beginAtZero: true,
                        grace: '20%',
                        ticks: {
                            color: mutedColor,
                            precision: 0,
                            maxTicksLimit: 6,
                            font: { family: "'Prompt', sans-serif", size: 11 }
                        },
                        grid: { color: gridColor },
                        border: { display: false }
                    }
                }
            }
        });
    }

    function renderSectionChart() {
        const canvas = document.getElementById('chart-section');
        if (!canvas) return;

        const teachers = DataManager.getTeachers();
        const records = DataManager.getLeaveRecords();
        const months = DataManager.getPeriodMonths();

        const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
        const periodRecords = records.filter(r =>
            months.some(m => m.month === Number(r.month) && m.year === DataManager.toBEYear(r.year))
        );

        const sections = [...new Set(teachers.map(t => t.section || 'ทั่วไป'))].sort();
        const personalData = [];
        const sickData = [];

        sections.forEach(sec => {
            const secTeacherIds = teachers.filter(t => (t.section || 'ทั่วไป') === sec).map(t => t.id);
            const secRecords = periodRecords.filter(r => secTeacherIds.includes(r.teacherId));
            
            personalData.push(r2(secRecords.filter(r => DataManager.normalizeLeaveType(r.type) === 'personal').reduce((s, r) => s + (Number(r.days) || 0), 0)));
            sickData.push(r2(secRecords.filter(r => DataManager.normalizeLeaveType(r.type) === 'sick').reduce((s, r) => s + (Number(r.days) || 0), 0)));
        });

        if (sectionChart) sectionChart.destroy();

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDark ? '#cbd5e1' : '#334155';
        const mutedColor = isDark ? '#94a3b8' : '#64748b';
        const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';

        sectionChart = new Chart(canvas, {
            type: 'bar',
            data: {
                labels: sections,
                datasets: [
                    {
                        label: 'ลาป่วย (วัน)',
                        data: sickData,
                        backgroundColor: 'rgba(239, 68, 68, 0.85)',
                        borderColor: 'rgba(239, 68, 68, 1)',
                        borderWidth: 0,
                        borderRadius: { topLeft: 6, topRight: 6 },
                        maxBarThickness: 24
                    },
                    {
                        label: 'ลากิจ (วัน)',
                        data: personalData,
                        backgroundColor: 'rgba(245, 158, 11, 0.85)',
                        borderColor: 'rgba(245, 158, 11, 1)',
                        borderWidth: 0,
                        borderRadius: { topLeft: 6, topRight: 6 },
                        maxBarThickness: 24
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: { top: 8, right: 8, left: 6, bottom: 2 }
                },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: {
                            color: textColor,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            boxWidth: 8,
                            boxHeight: 8,
                            font: { family: "'Prompt', sans-serif", size: 12, weight: '500' },
                            padding: 14
                        }
                    },
                    tooltip: {
                        titleFont: { family: "'Prompt', sans-serif", weight: '600' },
                        bodyFont: { family: "'Prompt', sans-serif" },
                        padding: 10,
                        cornerRadius: 8
                    },
                    datalabels: {
                        display: true,
                        color: textColor,
                        anchor: 'end',
                        align: 'top',
                        offset: 2,
                        clamp: true,
                        font: { family: "'Prompt', sans-serif", size: 11, weight: '600' },
                        formatter: (val) => val > 0 ? val : ''
                    }
                },
                scales: {
                    x: {
                        ticks: {
                            color: mutedColor,
                            font: { family: "'Prompt', sans-serif", size: 11 },
                            maxRotation: 40,
                            minRotation: 30,
                            autoSkip: false
                        },
                        grid: { display: false },
                        border: { color: gridColor }
                    },
                    y: {
                        beginAtZero: true,
                        grace: '20%',
                        ticks: {
                            color: mutedColor,
                            precision: 0,
                            maxTicksLimit: 6,
                            font: { family: "'Prompt', sans-serif", size: 11 }
                        },
                        grid: { color: gridColor },
                        border: { display: false }
                    }
                }
            }
        });
    }

    function renderPieChart() {
        const canvas = document.getElementById('chart-pie');
        if (!canvas) return;

        const records = DataManager.getLeaveRecords();
        const months = DataManager.getPeriodMonths();

        const periodRecords = records.filter(r =>
            months.some(m => m.month === r.month && m.year === r.year)
        );

        const totalPersonal = periodRecords.filter(r => r.type === 'personal').reduce((s, r) => s + r.days, 0);
        const totalSick = periodRecords.filter(r => r.type === 'sick').reduce((s, r) => s + r.days, 0);

        if (pieChart) pieChart.destroy();

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDark ? '#e2e8f0' : '#334155';
        const hasData = totalPersonal + totalSick > 0;

        pieChart = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: ['ลาป่วย', 'ลากิจ'],
                datasets: [{
                    data: hasData ? [totalSick, totalPersonal] : [1, 1],
                    backgroundColor: hasData
                        ? ['rgba(239, 68, 68, 0.85)', 'rgba(245, 158, 11, 0.85)']
                        : ['rgba(200,200,200,0.3)', 'rgba(200,200,200,0.3)'],
                    borderColor: hasData
                        ? ['rgba(239, 68, 68, 1)', 'rgba(245, 158, 11, 1)']
                        : ['rgba(200,200,200,0.5)', 'rgba(200,200,200,0.5)'],
                    borderWidth: 2,
                    hoverOffset: 10
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '70%',
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: textColor,
                            font: { family: "'Prompt', sans-serif", size: 13 },
                            padding: 20
                        }
                    },
                    tooltip: {
                        enabled: hasData,
                        titleFont: { family: "'Prompt', sans-serif" },
                        bodyFont: { family: "'Prompt', sans-serif" },
                        callbacks: {
                            label: (ctx) => `${ctx.label}: ${ctx.parsed} วัน`
                        }
                    },
                    datalabels: {
                        display: hasData
                    }
                }
            }
        });
    }

    function renderGenderChart() {
        const canvas = document.getElementById('chart-gender');
        if (!canvas) return;

        const teachers = DataManager.getTeachers();
        let maleCount = 0;
        let femaleCount = 0;
        let unspecCount = 0;

        teachers.forEach(t => {
            if (t.gender === 'ชาย') maleCount++;
            else if (t.gender === 'หญิง') femaleCount++;
            else unspecCount++;
        });

        if (genderChart) genderChart.destroy();

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDark ? '#e2e8f0' : '#334155';
        const hasData = teachers.length > 0;

        const labels = [];
        const data = [];
        const bgColors = [];
        const borderColors = [];

        if (maleCount > 0) { labels.push('ชาย'); data.push(maleCount); bgColors.push('rgba(59, 130, 246, 0.85)'); borderColors.push('rgba(59, 130, 246, 1)'); }
        if (femaleCount > 0) { labels.push('หญิง'); data.push(femaleCount); bgColors.push('rgba(236, 72, 153, 0.85)'); borderColors.push('rgba(236, 72, 153, 1)'); }
        if (unspecCount > 0) { labels.push('ไม่ระบุ'); data.push(unspecCount); bgColors.push('rgba(156, 163, 175, 0.85)'); borderColors.push('rgba(156, 163, 175, 1)'); }

        genderChart = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: hasData ? labels : ['ไม่มีข้อมูล'],
                datasets: [{
                    data: hasData ? data : [1],
                    backgroundColor: hasData ? bgColors : ['rgba(200,200,200,0.3)'],
                    borderColor: hasData ? borderColors : ['rgba(200,200,200,0.5)'],
                    borderWidth: 2,
                    hoverOffset: 10
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '66%',
                layout: {
                    padding: { top: 4, bottom: 4 }
                },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: textColor,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            boxWidth: 8,
                            boxHeight: 8,
                            font: { family: "'Prompt', sans-serif", size: 12, weight: '500' },
                            padding: 16
                        }
                    },
                    tooltip: {
                        enabled: hasData,
                        titleFont: { family: "'Prompt', sans-serif", weight: '600' },
                        bodyFont: { family: "'Prompt', sans-serif" },
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: {
                            label: (ctx) => `${ctx.label}: ${ctx.parsed} คน`
                        }
                    },
                    datalabels: {
                        display: hasData,
                        formatter: (val) => val + ' คน',
                        anchor: 'center',
                        align: 'center',
                        color: '#ffffff',
                        font: { family: "'Prompt', sans-serif", size: 12, weight: '600' }
                    }
                }
            }
        });
    }

    function renderTitleChart() {
        const canvas = document.getElementById('chart-title');
        if (!canvas) return;

        const teachers = DataManager.getTeachers();
        
        // Define title order
        const titleOrder = ['ลูกจ้างฯ', 'ครูอัตราจ้าง', 'พนักงานฯ', 'ครูผู้ช่วย', 'คศ.1', 'คศ.2', 'คศ.3', 'คศ.4'];
        const titleCounts = { 'ลูกจ้างฯ': 0, 'ครูอัตราจ้าง': 0, 'พนักงานฯ': 0, 'ครูผู้ช่วย': 0, 'คศ.1': 0, 'คศ.2': 0, 'คศ.3': 0, 'คศ.4': 0, 'ไม่ระบุ': 0 };

        teachers.forEach(t => {
            const title = t.title || '';
            if (title === '') titleCounts['ไม่ระบุ']++;
            else if (titleCounts[title] !== undefined) titleCounts[title]++;
            else titleCounts['ไม่ระบุ']++;
        });

        if (titleChart) titleChart.destroy();

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDark ? '#cbd5e1' : '#334155';
        const mutedColor = isDark ? '#94a3b8' : '#64748b';
        const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';

        const labels = [];
        const data = [];
        titleOrder.forEach(t => {
            labels.push(t);
            data.push(titleCounts[t]);
        });
        if (titleCounts['ไม่ระบุ'] > 0) {
            labels.push('ไม่ระบุ');
            data.push(titleCounts['ไม่ระบุ']);
        }

        titleChart = new Chart(canvas, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'จำนวนบุคลากร (คน)',
                        data: data,
                        backgroundColor: 'rgba(16, 185, 129, 0.85)',
                        borderColor: 'rgba(16, 185, 129, 1)',
                        borderWidth: 0,
                        borderRadius: { topLeft: 6, topRight: 6 },
                        maxBarThickness: 28
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: { top: 16, right: 8, left: 10, bottom: 2 }
                },
                plugins: {
                    legend: { display: false },
                    datalabels: {
                        display: true,
                        color: textColor,
                        anchor: 'end',
                        align: 'top',
                        offset: 2,
                        clamp: true,
                        font: { family: "'Prompt', sans-serif", size: 11, weight: '600' },
                        formatter: (val) => val > 0 ? val : ''
                    },
                    tooltip: {
                        titleFont: { family: "'Prompt', sans-serif", weight: '600' },
                        bodyFont: { family: "'Prompt', sans-serif" },
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: {
                            label: (ctx) => ` ${ctx.parsed.y} คน`
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: {
                            color: mutedColor,
                            font: { family: "'Prompt', sans-serif", size: 11 },
                            maxRotation: 40,
                            minRotation: 30,
                            autoSkip: false
                        },
                        grid: { display: false },
                        border: { color: gridColor }
                    },
                    y: {
                        beginAtZero: true,
                        grace: '20%',
                        ticks: {
                            color: mutedColor,
                            precision: 0,
                            maxTicksLimit: 6,
                            font: { family: "'Prompt', sans-serif", size: 11 }
                        },
                        grid: { color: gridColor },
                        border: { display: false }
                    }
                }
            }
        });
    }

    function renderPositionChart() {
        const canvas = document.getElementById('chart-position');
        if (!canvas) return;

        const teachers = DataManager.getTeachers();

        // Data structure
        const posOrder = ['ผู้บริหาร', 'ครู', 'ครูผู้ช่วย', 'พนักงานฯ', 'ครูอัตราจ้าง', 'ลูกจ้างฯ', 'ไม่ระบุ'];
        const counts = {};
        posOrder.forEach(p => { counts[p] = { 'ชาย': 0, 'หญิง': 0, 'ไม่ระบุ': 0 }; });

        teachers.forEach(t => {
            const section = t.section || '';
            const title = t.title || '';
            const gender = t.gender || 'ไม่ระบุ';
            
            let pos = '';
            if (section.includes('ผู้บริหาร') || section.includes('ผู้อำนวยการ')) {
                pos = 'ผู้บริหาร';
            } else if (title.includes('คศ')) {
                pos = 'ครู';
            } else if (title === 'ครูผู้ช่วย') {
                pos = 'ครูผู้ช่วย';
            } else if (title === 'พนักงานฯ') {
                pos = 'พนักงานฯ';
            } else if (title === 'ครูอัตราจ้าง') {
                pos = 'ครูอัตราจ้าง';
            } else if (title === 'ลูกจ้างฯ') {
                pos = 'ลูกจ้างฯ';
            } else {
                pos = 'ไม่ระบุ';
            }

            if (pos && counts[pos] && counts[pos][gender] !== undefined) {
                counts[pos][gender]++;
            }
        });

        if (positionChart) positionChart.destroy();

        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const textColor = isDark ? '#cbd5e1' : '#334155';
        const mutedColor = isDark ? '#94a3b8' : '#64748b';
        const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';

        const labels = posOrder;
        const maleData = posOrder.map(p => counts[p]['ชาย']);
        const femaleData = posOrder.map(p => counts[p]['หญิง']);
        const unspecData = posOrder.map(p => counts[p]['ไม่ระบุ']);
        const hasUnspec = unspecData.some(v => v > 0);

        const datasets = [
            {
                label: 'ชาย',
                data: maleData,
                backgroundColor: 'rgba(59, 130, 246, 0.85)',
                borderColor: 'rgba(59, 130, 246, 1)',
                borderWidth: 0,
                borderRadius: { topLeft: 5, topRight: 5 },
                maxBarThickness: 22
            },
            {
                label: 'หญิง',
                data: femaleData,
                backgroundColor: 'rgba(236, 72, 153, 0.85)',
                borderColor: 'rgba(236, 72, 153, 1)',
                borderWidth: 0,
                borderRadius: { topLeft: 5, topRight: 5 },
                maxBarThickness: 22
            }
        ];
        if (hasUnspec) {
            datasets.push({
                label: 'ไม่ระบุ',
                data: unspecData,
                backgroundColor: 'rgba(148, 163, 184, 0.85)',
                borderColor: 'rgba(148, 163, 184, 1)',
                borderWidth: 0,
                borderRadius: { topLeft: 5, topRight: 5 },
                maxBarThickness: 22
            });
        }

        positionChart = new Chart(canvas, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: { top: 16, right: 8, left: 6, bottom: 2 }
                },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: textColor,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            boxWidth: 8,
                            boxHeight: 8,
                            font: { family: "'Prompt', sans-serif", size: 12, weight: '500' },
                            padding: 14
                        }
                    },
                    tooltip: {
                        titleFont: { family: "'Prompt', sans-serif", weight: '600' },
                        bodyFont: { family: "'Prompt', sans-serif" },
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: {
                            label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y} คน`
                        }
                    },
                    datalabels: {
                        display: true,
                        color: textColor,
                        formatter: (val) => val > 0 ? val : '',
                        anchor: 'end',
                        align: 'top',
                        offset: 2,
                        clamp: true,
                        font: { family: "'Prompt', sans-serif", size: 11, weight: '600' }
                    }
                },
                scales: {
                    x: {
                        ticks: {
                            color: mutedColor,
                            font: { family: "'Prompt', sans-serif", size: 11 },
                            maxRotation: 40,
                            minRotation: 30,
                            autoSkip: false
                        },
                        grid: { display: false },
                        border: { color: gridColor }
                    },
                    y: {
                        beginAtZero: true,
                        grace: '20%',
                        ticks: {
                            color: mutedColor,
                            precision: 0,
                            maxTicksLimit: 6,
                            font: { family: "'Prompt', sans-serif", size: 11 }
                        },
                        grid: { color: gridColor },
                        border: { display: false }
                    }
                }
            }
        });
    }

    return { init, render };
})();
