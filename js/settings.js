/* ============================================
   Settings — Fiscal Year Period & Data Management
   (v2: PIN fields are write-only — server never sends the PIN back,
        so leaving them blank now means "keep the current password".)
   ============================================ */
const Settings = (() => {
    function escapeHtml(str) {
        if (!str) return '';
        return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function init() {
        // Rendered on navigate
    }

    function render() {
        const container = document.getElementById('settings-container');
        const settings = DataManager.getSettings();
        const months = DataManager.getPeriodMonths();

        // Build month <option> lists
        const startOpts = buildMonthOptions(settings.startMonth);
        const endOpts = buildMonthOptions(settings.endMonth);

        // Period preview
        const preview = months.map(m => `${DataManager.getThaiMonth(m.month)} ${m.year}`).join('  →  ');

        container.innerHTML = `
            <div class="settings-card">
                <h3><span class="material-icons-round">cloud_sync</span> การเชื่อมต่อฐานข้อมูล (Google Sheets)</h3>
                <div class="settings-form">
                    <div class="form-group admin-only">
                        <label for="setting-cloud-url">Google Apps Script Web App URL</label>
                        <input type="text" id="setting-cloud-url" value="${escapeHtml(DataManager.getCloudUrl())}" placeholder="https://script.google.com/macros/s/.../exec">
                        <small class="form-hint">ใส่ URL เมื่อ Deploy Apps Script เสร็จสิ้น เพื่อเชื่อมต่อ Cloud และดึงข้อมูลข้ามอุปกรณ์ (เปลี่ยนแค่แอดมินคนเดียว)</small>
                    </div>

                    <div class="form-group admin-only" style="margin-top:12px;">
                        <label for="setting-liff-id">LINE LIFF ID (สำหรับบังคับยืนยันตัวตนตอนยื่นใบลา)</label>
                        <input type="text" id="setting-liff-id" value="${escapeHtml(settings.liffId || '')}" placeholder="1234567890-AbCdEfGh">
                        <small class="form-hint">ปล่อยว่างไว้หากยังไม่ต้องการใช้ระบบ LIFF (ครูจะต้องเลือกชื่อตัวเองจาก Dropdown แบบเดิม)</small>
                    </div>

                    <div class="export-import-btns admin-only" style="margin-top: 12px;">
                        <button class="btn-primary" id="btn-force-sync" style="background:var(--primary);">
                            <span class="material-icons-round">backup</span>
                            ส่งข้อมูลทั้งหมดขึ้น Cloud ทันที
                        </button>
                    </div>
                </div>
            </div>

            <div class="settings-card">
                <h3><span class="material-icons-round">domain</span> ข้อมูลโรงเรียนและผู้บริหาร</h3>
                <div class="settings-form">
                    <div class="form-group admin-only">
                        <label for="setting-school-name">ชื่อโรงเรียน</label>
                        <input type="text" id="setting-school-name" value="${escapeHtml(settings.schoolName || '')}" placeholder="เช่น โรงเรียนตัวอย่างวิทยา">
                    </div>
                    <div class="form-group admin-only" style="margin-top: 12px;">
                        <label for="setting-director-name">ชื่อผู้อำนวยการ</label>
                        <input type="text" id="setting-director-name" value="${escapeHtml(settings.directorName || '')}" placeholder="เช่น นายสมมติ ใจดี">
                    </div>
                    <div class="form-group admin-only" style="margin-top: 12px;">
                        <label for="setting-deputy-name">ชื่อรองผู้อำนวยการ</label>
                        <input type="text" id="setting-deputy-name" value="${escapeHtml(settings.deputyName || '')}" placeholder="เช่น นางสาวรองบริหาร ใจสู้">
                    </div>
                    <div class="form-group admin-only" style="margin-top: 12px;">
                        <label for="setting-hr-name">ชื่อหัวหน้ากลุ่มบริหารงานบุคคล</label>
                        <input type="text" id="setting-hr-name" value="${escapeHtml(settings.hrName || '')}" placeholder="เช่น นายบุคคล รักงาน">
                    </div>
                </div>
            </div>

            <div class="settings-card">
                <h3><span class="material-icons-round">date_range</span> รอบปีงบประมาณ</h3>
                <div class="settings-form">
                    <div class="form-row" style="grid-template-columns: 1fr 1fr 1fr;">
                        <div class="form-group">
                            <label for="setting-start-month">เดือนเริ่มต้น</label>
                            <select id="setting-start-month">${startOpts}</select>
                        </div>
                        <div class="form-group">
                            <label for="setting-end-month">เดือนสิ้นสุด</label>
                            <select id="setting-end-month">${endOpts}</select>
                        </div>
                        <div class="form-group">
                            <label for="setting-year">ปี พ.ศ. (เริ่มต้น)</label>
                            <input type="number" id="setting-year" value="${settings.fiscalYear}" min="2500" max="2600">
                        </div>
                    </div>

                    <div class="settings-preview">
                        <span class="material-icons-round">info</span>
                        <div>
                            <div style="font-weight:600;margin-bottom:4px;">รอบปัจจุบัน (${months.length} เดือน)</div>
                            <div>${preview}</div>
                        </div>
                    </div>

                    <div class="form-group admin-only" style="margin-top:12px;">
                        <label for="setting-holidays">วันหยุดราชการ / นักขัตฤกษ์ (ไม่นับเป็นวันลา)</label>
                        <textarea id="setting-holidays" rows="2" placeholder="ระบุวันที่คั่นด้วยลูกน้ำ เช่น 5/12/2569, 10/12/2569 หรือ 2026-12-05">${escapeHtml(settings.holidays || '')}</textarea>
                        <small class="form-hint">รองรับรูปแบบ ว/ด/พ.ศ. หรือ YYYY-MM-DD ระบบจะหักออกจากการคำนวณวันลาอัตโนมัติ (นอกเหนือจากวันเสาร์-อาทิตย์)</small>
                    </div>

                    <div class="form-group admin-only" style="margin-top:12px;">
                        <label for="setting-admin-pin">เปลี่ยนรหัสผ่านผู้ดูแลระบบ (PIN)</label>
                        <input type="text" id="setting-admin-pin" value="" maxlength="10" inputmode="numeric" placeholder="เว้นว่างไว้ = ไม่เปลี่ยนรหัสผ่านเดิม">
                        <small class="form-hint">เพื่อความปลอดภัย ระบบจะไม่แสดงรหัสผ่านปัจจุบัน กรอกเฉพาะเมื่อต้องการตั้งรหัสผ่านใหม่เท่านั้น</small>
                    </div>

                    <div class="form-group admin-only" style="margin-top:12px;">
                        <label for="setting-late-admin-pin">เปลี่ยนรหัสผ่านครูเวร (บันทึกมาสาย)</label>
                        <input type="text" id="setting-late-admin-pin" value="" maxlength="10" inputmode="numeric" placeholder="เว้นว่างไว้ = ไม่เปลี่ยนรหัสผ่านเดิม (ค่าเริ่มต้น 4321)">
                        <small class="form-hint">ใช้สำหรับล็อกอินเข้าจัดการข้อมูลมาสาย — เว้นว่างไว้หากไม่ต้องการเปลี่ยน</small>
                    </div>

                    <div id="month-count-warning" style="display:none;color:#ef4444;font-size:0.85rem;font-weight:500;">
                        ⚠️ รอบปีงบประมาณต้องไม่เกิน 6 เดือน
                    </div>

                    <button class="btn-primary" id="btn-save-settings">
                        <span class="material-icons-round">save</span>
                        บันทึกการตั้งค่า
                    </button>
                </div>
            </div>

            <div class="settings-card">
                <h3><span class="material-icons-round">import_export</span> สำรอง / นำเข้าข้อมูล</h3>
                <div class="settings-form">
                    <p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:4px;">
                        ข้อมูลเก็บอยู่ในเบราว์เซอร์เครื่องนี้เท่านั้น ควรสำรองข้อมูลเป็นประจำ
                    </p>
                    <div class="export-import-btns">
                        <button class="btn-secondary" id="btn-export">
                            <span class="material-icons-round">download</span>
                            Export JSON
                        </button>
                        <button class="btn-secondary" id="btn-import">
                            <span class="material-icons-round">upload</span>
                            Import JSON
                        </button>
                        <input type="file" id="import-file" accept=".json" style="display:none;">
                    </div>
                </div>
            </div>

            <div class="settings-card admin-only">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;">
                    <div style="flex: 1; min-width: 220px;">
                        <h3 style="margin-top: 0; margin-bottom: 6px; padding-bottom: 0; border-bottom: none;"><span class="material-icons-round" style="color: #06c755;">notifications_active</span> ส่งแจ้งเตือน LINE</h3>
                        <div style="color: var(--text-secondary); font-size: 0.85rem; line-height: 1.4;">กวาดส่งรายการลาที่ค้างอยู่ (ยกเว้นลาคลอด) ไปยัง LINE ของคุณครูแต่ละคน</div>
                    </div>
                    <div>
                        <button class="btn-primary" id="btn-send-line-notify" style="background: linear-gradient(135deg, #06c755, #05b04c); border: none; padding: 10px 18px; border-radius: 8px; font-weight: 500; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; transition: all 0.2s;">
                            <span class="material-icons-round" id="icon-send-line" style="font-size: 1.15rem;">send</span>
                            <span id="text-send-line">ส่งแจ้งเตือน LINE ทันที</span>
                        </button>
                    </div>
                </div>
            </div>

            <div class="settings-card danger-zone admin-only">
                <h3><span class="material-icons-round">warning</span> โซนอันตราย</h3>
                <div class="settings-form">
                    <div class="export-import-btns">
                        <button class="btn-danger" id="btn-clear-data">
                            <span class="material-icons-round">cleaning_services</span>
                            ล้างข้อมูลวันลาทั้งหมด
                        </button>
                    </div>
                </div>
            </div>
        `;

        // --- Event listeners ---
        document.getElementById('btn-save-settings').addEventListener('click', saveSettings);
        // 🔔 ระบบแจ้งเตือน LINE วันลา (ปุ่มกดพร้อมสถานะโหลด)
        const btnSendLine = document.getElementById('btn-send-line-notify');
        if (btnSendLine) {
            btnSendLine.addEventListener('click', () => {
                App.confirm('ระบบจะส่งแจ้งเตือนรายการลาทั้งหมดที่ค้างอยู่ (ยกเว้นลาคลอด) ไปยัง LINE ของครูแต่ละคนทันที ต้องการเริ่มส่งข้อความใช่หรือไม่?', async () => {
                    const icon = document.getElementById('icon-send-line');
                    const text = document.getElementById('text-send-line');

                    btnSendLine.disabled = true;
                    btnSendLine.style.opacity = '0.7';
                    btnSendLine.style.cursor = 'not-allowed';
                    if (icon) icon.textContent = 'hourglass_top';
                    if (text) text.textContent = 'กำลังส่งแจ้งเตือน...';

                    App.showToast('กำลังส่งแจ้งเตือนไปยัง LINE กรุณารอสักครู่...', 'info');

                    try {
                        const result = await DataManager.setLeaveNotifyEnabled(true);
                        if (result.status === 'success') {
                            const d = result.detail || {};
                            const sent = d.sent || 0;
                            const skipped = d.skippedNoLine || 0;
                            const failed = d.failed || 0;
                            if (d.quotaExceeded) {
                                App.showToast(`โควต้า LINE เต็ม! ส่งได้ ${sent} คน, ค้าง/ล้มเหลว ${failed} คน`, 'warning');
                            } else if (failed > 0) {
                                App.showToast(`ส่งสำเร็จ ${sent} คน, ไม่สำเร็จ ${failed} คน, ยังไม่ผูก LINE ${skipped} คน`, 'warning');
                            } else if (sent === 0 && skipped > 0) {
                                App.showToast(`ไม่มีรายการที่ส่งได้ (ยังไม่ผูก LINE ${skipped} คน)`, 'info');
                            } else if (sent === 0) {
                                App.showToast('ไม่มีรายการลาค้างแจ้งเตือนในขณะนี้', 'info');
                            } else {
                                const skipNote = skipped > 0 ? ` (ข้ามยังไม่ผูก LINE ${skipped} คน)` : '';
                                App.showToast(`ส่งแจ้งเตือน LINE สำเร็จ ${sent} คน${skipNote}`, 'success');
                            }
                        } else {
                            App.showToast('เกิดข้อผิดพลาด: ' + (result.message || 'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้'), 'error');
                        }
                    } catch (err) {
                        App.showToast('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์', 'error');
                    } finally {
                        btnSendLine.disabled = false;
                        btnSendLine.style.opacity = '1';
                        btnSendLine.style.cursor = 'pointer';
                        if (icon) icon.textContent = 'send';
                        if (text) text.textContent = 'ส่งแจ้งเตือน LINE ทันที';
                    }
                });
            });
        }
        const forceSyncBtn = document.getElementById('btn-force-sync');
        if (forceSyncBtn) {
            forceSyncBtn.addEventListener('click', forceSync);
        }
        document.getElementById('btn-export').addEventListener('click', exportData);
        document.getElementById('btn-import').addEventListener('click', () =>
            document.getElementById('import-file').click()
        );
        document.getElementById('import-file').addEventListener('change', importData);
        document.getElementById('btn-clear-data').addEventListener('click', clearData);

        // Live validation for month count
        const startSel = document.getElementById('setting-start-month');
        const endSel = document.getElementById('setting-end-month');
        const yearInput = document.getElementById('setting-year');

        [startSel, endSel, yearInput].forEach(el => {
            el.addEventListener('change', validateMonthCount);
        });
    }

    function buildMonthOptions(selected) {
        return Array.from({ length: 12 }, (_, i) => {
            const m = i + 1;
            return `<option value="${m}" ${m === selected ? 'selected' : ''}>${DataManager.getThaiMonthFull(m)}</option>`;
        }).join('');
    }

    function calcMonthCount(start, end) {
        if (start <= end) return end - start + 1;
        return (12 - start + 1) + end;
    }

    function validateMonthCount() {
        const start = parseInt(document.getElementById('setting-start-month').value);
        const end = parseInt(document.getElementById('setting-end-month').value);
        const count = calcMonthCount(start, end);
        const warning = document.getElementById('month-count-warning');
        const btn = document.getElementById('btn-save-settings');

        if (count > 6) {
            warning.style.display = 'block';
            btn.disabled = true;
            btn.style.opacity = '0.5';
        } else {
            warning.style.display = 'none';
            btn.disabled = false;
            btn.style.opacity = '1';
        }
    }

    async function saveSettings() {
        const startMonth = parseInt(document.getElementById('setting-start-month').value);
        const endMonth = parseInt(document.getElementById('setting-end-month').value);
        const fiscalYear = parseInt(document.getElementById('setting-year').value);
        const adminPinEl = document.getElementById('setting-admin-pin');
        const adminPin = adminPinEl ? adminPinEl.value.trim() : '';
        const lateAdminPinEl = document.getElementById('setting-late-admin-pin');
        const lateAdminPin = lateAdminPinEl ? lateAdminPinEl.value.trim() : '';
        const schoolName = document.getElementById('setting-school-name').value.trim();
        const directorName = document.getElementById('setting-director-name').value.trim();
        const deputyName = document.getElementById('setting-deputy-name').value.trim();
        const hrName = document.getElementById('setting-hr-name').value.trim();
        const cloudUrlEl = document.getElementById('setting-cloud-url');
        const cloudUrl = cloudUrlEl ? cloudUrlEl.value.trim() : DataManager.getCloudUrl();
        const liffIdEl = document.getElementById('setting-liff-id');
        const liffId = liffIdEl ? liffIdEl.value.trim() : '';
        const holidaysEl = document.getElementById('setting-holidays');
        const holidays = holidaysEl ? holidaysEl.value.trim() : '';

        const count = calcMonthCount(startMonth, endMonth);
        if (count > 6) {
            if (window.App) App.showToast('ไม่สามารถบันทึกได้ กรอบเวลาต้องไม่เกิน 6 เดือน', 'error');
            return;
        }

        if (!fiscalYear || fiscalYear < 2500 || fiscalYear > 2600) {
            App.showToast('กรุณากรอกปี พ.ศ. ที่ถูกต้อง', 'error');
            return;
        }

        // PIN fields are optional now: the server never echoes the current PIN back to the
        // browser, so an empty field here means "leave the existing password untouched"
        // (Code-api.js already keeps the old PIN server-side whenever it isn't included).
        const patch = { startMonth, endMonth, fiscalYear, schoolName, directorName, deputyName, hrName, liffId, holidays };
        if (adminPin) patch.adminPin = adminPin;
        if (lateAdminPin) patch.lateAdminPin = lateAdminPin;

        DataManager.setCloudUrl(cloudUrl);
        DataManager.updateSettings(patch);

        if ((adminPin || lateAdminPin) && DataManager.getCloudUrl()) {
            App.showToast('กำลังบันทึกรหัสผ่านใหม่ขึ้น Cloud...', 'info');
            const synced = await DataManager.forceSyncToCloud();
            if (synced) {
                App.showToast('บันทึกการตั้งค่าและอัปเดตรหัสผ่านใหม่เรียบร้อย', 'success');
            } else {
                App.showToast('อัปเดตรหัสผ่านขึ้น Cloud ไม่สำเร็จ กรุณาลองกดซิงค์อีกครั้ง', 'error');
            }
        } else {
            App.showToast('บันทึกการตั้งค่าเรียบร้อย');
        }

        // Always clear the PIN inputs after saving so a typed-in new PIN never lingers on screen
        if (adminPinEl) adminPinEl.value = '';
        if (lateAdminPinEl) lateAdminPinEl.value = '';

        render(); // Refresh preview
    }

    async function forceSync() {
        const url = DataManager.getCloudUrl();
        if (!url) {
            App.showToast('กรุณาใส่ Web App URL และบันทึกการตั้งค่าก่อน', 'warning');
            return;
        }

        App.confirm('คุณต้องการนำข้อมูลในเครื่องนี้ ไปทับข้อมูลบน Cloud ทั้งหมดหรือไม่?', async () => {
            const btn = document.getElementById('btn-force-sync');
            btn.disabled = true;
            btn.innerHTML = '<span class="material-icons-round spinning">sync</span> กำลังซิงค์...';

            const success = await DataManager.forceSyncToCloud();

            btn.disabled = false;
            btn.innerHTML = '<span class="material-icons-round">backup</span> ส่งข้อมูลทั้งหมดขึ้น Cloud ทันที';
            if (success) {
                App.showToast('ซิงค์ข้อมูลขึ้น Cloud เรียบร้อย', 'success');
            } else {
                App.showToast('ซิงค์ข้อมูลไม่สำเร็จ โปรดตรวจสอบการเชื่อมต่อ', 'error');
            }
        });
    }

    function exportData() {
        const json = DataManager.exportData();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const settings = DataManager.getSettings();
        a.download = `leave-data-${settings.fiscalYear}-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        App.showToast('ส่งออกข้อมูลเรียบร้อย');
    }

    function importData(e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const data = JSON.parse(ev.target.result);
                if (!data.teachers && !data.leaveRecords && !data.settings) {
                    throw new Error('Invalid format');
                }
                App.confirm(
                    'ต้องการนำเข้าข้อมูลหรือไม่?\nข้อมูลปัจจุบันจะถูกแทนที่',
                    () => {
                        DataManager.importData(ev.target.result);
                        App.showToast('นำเข้าข้อมูลเรียบร้อย');
                        render();
                    }
                );
            } catch (err) {
                App.showToast('ไฟล์ไม่ถูกต้อง กรุณาเลือกไฟล์ JSON ที่ส่งออกจากระบบ', 'error');
            }
        };
        reader.readAsText(file);
        e.target.value = ''; // Reset input
    }

    async function clearData() {
        const pin = prompt('การล้างข้อมูลวันลาเป็นเรื่องสำคัญ!\nกรุณากรอกรหัสผ่านผู้ดูแลระบบ (PIN) เพื่อยืนยัน:');
        if (pin === null) return;

        const btn = document.getElementById('btn-clear-data');
        const originalHtml = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="material-icons-round spinning">sync</span> กำลังตรวจสอบ...';
        }

        // The PIN is verified against the server now (it's no longer cached locally),
        // via a dedicated check that does not disturb the current logged-in session.
        const verified = await DataManager.verifyAdminPin(pin);

        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }

        if (!verified) {
            App.showToast('รหัสผ่านไม่ถูกต้อง หรือไม่สามารถตรวจสอบได้ ล้มเลิกการล้างข้อมูล', 'error');
            return;
        }

        App.confirm(
            'ยืนยันอีกครั้ง: คุณแน่ใจหรือไม่ว่าจะล้างข้อมูลวันลาทั้งหมด?\n(ข้อมูลวันลาของทุกคนจะหายไป แต่รายชื่อครูและการตั้งค่าจะยังอยู่)\nการกระทำนี้ไม่สามารถย้อนกลับได้',
            () => {
                DataManager.clearLeaveData();
                App.showToast('ล้างข้อมูลวันลาเรียบร้อย', 'info');
                render();
            }
        );
    }

    function loadDemo() {
        App.confirm(
            'ต้องการโหลดข้อมูลจำลองหรือไม่?\nข้อมูลปัจจุบันจะถูกแทนที่',
            () => {
                DataManager.loadDemoData();
                App.showToast('โหลดข้อมูลจำลองเรียบร้อย');
                render();
            }
        );
    }

    return { init, render };
})();
