const API_BASE = "/api";
let appData = null;

const formatINR = (value) => `₹${Number(value).toLocaleString("en-IN")}`;

async function apiCall(path, options = {}) {
    const res = await fetch(`${API_BASE}${path}`, {
        headers: { "Content-Type": "application/json" },
        ...options
    });
    if (!res.ok) {
        let message = `Request failed: ${res.status}`;
        try {
            const data = await res.json();
            if (data?.error) message = data.error;
        } catch (_e) {
            // Keep fallback message if response is not JSON.
        }
        throw new Error(message);
    }
    return res.json();
}

function normalizeAccountType(input, fallback = "savings") {
    if (!input) return fallback;
    const val = String(input).trim().toLowerCase();
    if (val.includes("current")) return "current";
    if (val.includes("saving")) return "savings";
    if (val === "savings" || val === "current") return val;
    return fallback;
}

function extractInviteToken(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (!raw.includes("token=")) return raw;
    try {
        const url = new URL(raw, window.location.origin);
        return url.searchParams.get("token") || raw;
    } catch (_e) {
        const parts = raw.split("token=");
        return parts[1] ? parts[1].split("&")[0] : raw;
    }
}

function showToast(message) {
    let toast = document.querySelector(".toast");
    if (!toast) {
        toast = document.createElement("div");
        toast.className = "toast";
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 1800);
}

function calculateDaysLeft(deadline) {
    const due = new Date(deadline);
    const now = new Date();
    const diffMs = due.setHours(0, 0, 0, 0) - now.setHours(0, 0, 0, 0);
    return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

function renderDashboardSummary() {
    if (!appData) return;
    const total = appData.accounts.savings + appData.accounts.current;
    const balanceNode = document.getElementById("totalBalanceValue");
    if (balanceNode) {
        balanceNode.textContent = `${formatINR(total)}.00`;
    }
    const savingsNode = document.getElementById("savingsBalanceValue");
    const currentNode = document.getElementById("currentBalanceValue");
    if (savingsNode) savingsNode.textContent = `${formatINR(appData.accounts.savings)}.00`;
    if (currentNode) currentNode.textContent = `${formatINR(appData.accounts.current)}.00`;
    const savingsLabel = document.getElementById("savingsLabel");
    const currentLabel = document.getElementById("currentLabel");
    if (savingsLabel) {
        savingsLabel.textContent = appData.primary_account_type === "savings" ? "Primary savings account" : "Savings account";
    }
    if (currentLabel) {
        currentLabel.textContent = appData.primary_account_type === "current" ? "Primary current account" : "Current account";
    }
    const welcomeTitle = document.getElementById("welcomeTitle");
    const welcomeSubtitle = document.getElementById("welcomeSubtitle");
    if (welcomeTitle) {
        welcomeTitle.textContent = `Welcome back, ${appData.user?.name || "Customer"}!`;
    }
    if (welcomeSubtitle) {
        welcomeSubtitle.textContent = "Here's a summary of your accounts and lockers.";
    }
}

function renderRecentTransactions() {
    const list = document.getElementById("recentTransactionsList");
    if (!list || !appData) return;
    list.innerHTML = "";
    const top = appData.transactions.slice(0, 3);
    top.forEach((tx) => {
        const li = document.createElement("li");
        const iconClass = tx.type === "credit" ? "salary" : "grocery";
        const label = tx.type === "credit" ? "Credit" : "Debit";
        li.innerHTML = `
            <div class="tx-info">
                <div class="tx-icon ${iconClass}"><i class="fa-solid ${tx.type === "credit" ? "fa-building-columns" : "fa-basket-shopping"}"></i></div>
                <div>
                    <h4>${label}</h4>
                    <p>${tx.date}</p>
                </div>
            </div>
            <div class="tx-amount ${tx.type === "credit" ? "positive" : "negative"}">
                ${tx.type === "credit" ? "+" : "-"}${formatINR(tx.amount)}
            </div>
        `;
        list.appendChild(li);
    });
}

function renderLockers() {
    const grid = document.getElementById("smartLockersGrid");
    if (!grid || !appData) return;
    grid.innerHTML = "";

    appData.lockers.forEach((locker) => {
        const progress = Math.min(100, Math.round((locker.saved_amount / locker.target_amount) * 100 || 0));
        const card = document.createElement("div");
        card.className = "locker-card";
        card.innerHTML = `
            <div class="locker-header">
                <div class="locker-icon ${locker.name.toLowerCase().includes("travel") ? "travel" : "tech"}">
                    <i class="fa-solid ${locker.name.toLowerCase().includes("travel") ? "fa-plane" : "fa-laptop"}"></i>
                </div>
                <div class="locker-status ${locker.lock_type === "strict" ? "strict" : "flexible"}">
                    ${locker.lock_type === "strict" ? "Strict Lock" : "Flexible Lock"}
                </div>
            </div>
            <h3 class="locker-name">${locker.name}</h3>
            <div class="locker-amounts">
                <div>
                    <span class="label">Saved Amount</span>
                    <h4>${formatINR(locker.saved_amount)}</h4>
                </div>
                <div class="text-right">
                    <span class="label">Target Amount</span>
                    <h4>${formatINR(locker.target_amount)}</h4>
                </div>
            </div>
            <div class="progress-container"><div class="progress-bar" data-target-width="${progress}%"></div></div>
            <div class="locker-footer">
                <span class="days-left"><i class="fa-regular fa-calendar"></i> ${calculateDaysLeft(locker.deadline)} days left</span>
                <div class="locker-actions">
                    <button class="btn btn-sm btn-outline withdraw-btn" data-id="${locker.id}">Withdraw</button>
                    <button class="btn btn-sm btn-primary add-btn" data-id="${locker.id}">Add Money</button>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });

    requestAnimationFrame(() => {
        document.querySelectorAll(".progress-bar[data-target-width]").forEach((bar) => {
            bar.style.width = bar.getAttribute("data-target-width");
        });
    });
}

function renderTransactions() {
    const tableBody = document.getElementById("transactionsTableBody");
    if (!tableBody || !appData) return;
    tableBody.innerHTML = "";
    appData.transactions.forEach((tx) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${tx.date}</td>
            <td>${tx.type === "debit" ? "-" : "+"}${formatINR(tx.amount)}</td>
            <td>${tx.type}</td>
            <td><span class="status-pill ${tx.status.toLowerCase()}">${tx.status}</span></td>
        `;
        tableBody.appendChild(tr);
    });
}

function renderSharedLockers() {
    const sharedGrid = document.getElementById("sharedLockersGrid");
    if (!sharedGrid || !appData) return;
    sharedGrid.innerHTML = "";
    appData.shared_lockers.forEach((group) => {
        const inviteRows = (group.invites || [])
            .map((inv) => `<li>${inv.phone} - ${inv.status} - token: <code>${inv.token}</code></li>`)
            .join("");
        const card = document.createElement("div");
        card.className = "locker-card";
        card.innerHTML = `
            <div class="locker-header">
                <div class="locker-icon shared"><i class="fa-solid fa-users"></i></div>
                <div class="locker-status flexible">Group Locker</div>
            </div>
            <h3 class="locker-name">${group.name}</h3>
            <div class="shared-members">Members: ${group.members.join(", ")}</div>
            <div class="contribution">Total Contribution: ${formatINR(group.contribution)}</div>
            <div class="shared-members">Invites:</div>
            <ul class="shared-members">${inviteRows || "<li>No invites yet</li>"}</ul>
            <div class="locker-actions">
                <button class="btn btn-sm btn-primary shared-contribute-btn" data-id="${group.id}">Contribute</button>
            </div>
        `;
        sharedGrid.appendChild(card);
    });
}

function renderAiInsights() {
    const aiList = document.getElementById("aiInsightsList");
    if (!aiList || !appData) return;
    aiList.innerHTML = "";
    appData.ai_insights.forEach((tip) => {
        const card = document.createElement("div");
        card.className = "card";
        card.innerHTML = `
            <div class="ai-suggestion">
                <div class="ai-icon-large"><i class="fa-solid fa-lightbulb"></i></div>
                <div class="ai-text">
                    <h4>Smart Suggestion</h4>
                    <p>${tip}</p>
                </div>
            </div>
        `;
        aiList.appendChild(card);
    });
}

function showCompoundResult({ principal, total, interest }) {
    const el = document.getElementById("ciResult");
    if (!el) return;
    el.innerHTML = `
        <h4>Result</h4>
        <table>
            <tr><th>Principal</th><td>${formatINR(principal)}</td></tr>
            <tr><th>Final Amount</th><td>${formatINR(total.toFixed(2))}</td></tr>
            <tr><th>Total Interest</th><td>${formatINR(interest.toFixed(2))}</td></tr>
        </table>
    `;
}

function showBudgetResult(salary, breakdown) {
    const el = document.getElementById("budgetResult");
    if (!el) return;
    el.innerHTML = `
        <h4>Monthly Budget for ${formatINR(salary)}</h4>
        <table>
            <tr><th>Category</th><th>Amount (₹)</th><th>Percentage</th></tr>
            <tr><td>Needs</td><td>${formatINR(breakdown.needs.toFixed(0))}</td><td>${breakdown.needsPct}%</td></tr>
            <tr><td>Investments</td><td>${formatINR(breakdown.invest.toFixed(0))}</td><td>${breakdown.investPct}%</td></tr>
            <tr><td>Savings</td><td>${formatINR(breakdown.savings.toFixed(0))}</td><td>${breakdown.savingsPct}%</td></tr>
        </table>
    `;
}

function showInflationResult({ amount, nominalFinal, realFinal, years, lossPct }) {
    const el = document.getElementById("inflationResult");
    if (!el) return;
    el.innerHTML = `
        <h4>Investment Summary (₹${amount} for ${years} years)</h4>
        <table>
            <tr><th>Nominal Final Value</th><td>${formatINR(nominalFinal.toFixed(2))}</td></tr>
            <tr><th>Real Final Value (after inflation)</th><td>${formatINR(realFinal.toFixed(2))}</td></tr>
            <tr><th>Value Lost to Inflation</th><td>${formatINR((nominalFinal - realFinal).toFixed(2))} (${lossPct.toFixed(2)}%)</td></tr>
        </table>
    `;
}

function showBudgetChart(targetId, salary, breakdown) {
    const host = document.getElementById(targetId);
    if (!host) return;
    host.innerHTML = `
        <h4>Budget for ${formatINR(salary)}</h4>
        <div class="budget-bars">
            <div class="budget-bar budget-needs" style="flex:${breakdown.needsPct}">
                Needs ${breakdown.needsPct}% (${formatINR(breakdown.needs.toFixed(0))})
            </div>
            <div class="budget-bar budget-invest" style="flex:${breakdown.investPct}">
                Invest ${breakdown.investPct}% (${formatINR(breakdown.invest.toFixed(0))})
            </div>
            <div class="budget-bar budget-savings" style="flex:${breakdown.savingsPct}">
                Save ${breakdown.savingsPct}% (${formatINR(breakdown.savings.toFixed(0))})
            </div>
        </div>
    `;
}

function showInflationChart(targetId, amount, nominalFinal, realFinal, years) {
    const host = document.getElementById(targetId);
    if (!host) return;
    const max = Math.max(nominalFinal, realFinal);
    const nominalWidth = (nominalFinal / max) * 100;
    const realWidth = (realFinal / max) * 100;
    host.innerHTML = `
        <h4>Nominal vs Real Value after ${years} years</h4>
        <div class="inflation-bars">
            <div class="inflation-bar inflation-nominal" style="width:${nominalWidth}%">
                Nominal ${formatINR(nominalFinal.toFixed(0))}
            </div>
        </div>
        <div class="inflation-bars">
            <div class="inflation-bar inflation-real" style="width:${realWidth}%">
                Real ${formatINR(realFinal.toFixed(0))}
            </div>
        </div>
    `;
}

async function refreshAllData() {
    appData = await apiCall("/data");
    renderDashboardSummary();
    renderRecentTransactions();
    renderLockers();
    renderTransactions();
    renderSharedLockers();
    renderAiInsights();
}

document.addEventListener("DOMContentLoaded", async () => {
    const menuItems = document.querySelectorAll(".menu-item");
    const pageSections = document.querySelectorAll(".page-section");

    menuItems.forEach((item) => {
        item.addEventListener("click", () => {
            menuItems.forEach((i) => i.classList.remove("active"));
            pageSections.forEach((s) => s.classList.remove("active"));
            item.classList.add("active");
            document.getElementById(item.getAttribute("data-target")).classList.add("active");
        });
    });

    window.openLockerModal = function openLockerModal() {
        document.getElementById("createLockerModal").classList.add("active");
    };

    window.closeLockerModal = function closeLockerModal() {
        document.getElementById("createLockerModal").classList.remove("active");
        document.getElementById("createLockerForm").reset();
    };

    window.handleLockerSubmit = async function handleLockerSubmit(event) {
        event.preventDefault();
        const payload = {
            name: document.getElementById("lockerName").value.trim(),
            target_amount: Number(document.getElementById("targetAmount").value),
            deadline: document.getElementById("deadline").value,
            lock_type: document.querySelector('input[name="lockType"]:checked').value
        };
        if (!payload.name || !payload.target_amount || !payload.deadline) return;
        await apiCall("/lockers", { method: "POST", body: JSON.stringify(payload) });
        closeLockerModal();
        await refreshAllData();
        showToast(`Locker "${payload.name}" created`);
    };

    document.addEventListener("click", async (event) => {
        const addBtn = event.target.closest(".add-btn");
        const withdrawBtn = event.target.closest(".withdraw-btn");
        const contributeBtn = event.target.closest(".shared-contribute-btn");
        if (addBtn) {
            if (!appData) {
                showToast("Data not loaded yet");
                return;
            }
            const primary = appData.primary_account_type || "savings";
            const available = appData.accounts?.[primary] ?? 0;
            const amount = Number(
                window.prompt(
                    `Amount to add to locker (₹)\nAvailable in ${primary} account: ${formatINR(available)}`,
                    "1000"
                )
            );
            if (!amount || amount <= 0) return;
            if (amount > available) {
                showToast("Not enough money in your account to add to this locker.");
                return;
            }
            try {
                await apiCall(`/lockers/${addBtn.dataset.id}/add`, {
                    method: "POST",
                    body: JSON.stringify({ amount })
                });
                await refreshAllData();
                showToast("Money added to locker");
            } catch (e) {
                showToast(`Locker add failed: ${e.message}`);
            }
        }
        if (withdrawBtn) {
            const amount = Number(window.prompt("Amount to withdraw (₹):", "500"));
            if (!amount || amount <= 0) return;
            await apiCall(`/lockers/${withdrawBtn.dataset.id}/withdraw`, {
                method: "POST",
                body: JSON.stringify({ amount })
            });
            await refreshAllData();
            showToast("Money withdrawn from locker");
        }
        if (contributeBtn) {
            const memberName = window.prompt("Contributor name:");
            const amount = Number(window.prompt("Contribution amount (₹):", "500"));
            if (!memberName || !amount || amount <= 0) return;
            try {
                await apiCall(`/shared-lockers/${contributeBtn.dataset.id}/contribute`, {
                    method: "POST",
                    body: JSON.stringify({ member_name: memberName, amount })
                });
                await refreshAllData();
                showToast("Contribution added");
            } catch (e) {
                showToast(`Contribution failed: ${e.message}`);
            }
        }
    });

    document.getElementById("transferMoneyBtn")?.addEventListener("click", async () => {
        const accountTypeInput = window.prompt("Transfer from which account? (savings/current)", appData?.primary_account_type || "savings");
        const amount = Number(window.prompt("Amount to transfer (₹):", "1000"));
        if (!amount || amount <= 0 || !accountTypeInput) return;
        const accountType = normalizeAccountType(accountTypeInput, appData?.primary_account_type || "savings");
        try {
            await apiCall("/accounts/transfer", {
                method: "POST",
                body: JSON.stringify({ amount, account_type: accountType })
            });
            await refreshAllData();
            showToast(`Money transferred from ${accountType} account`);
        } catch (e) {
            showToast(`Transfer failed: ${e.message}`);
        }
    });
    document.getElementById("addToLockerBtn")?.addEventListener("click", () => {
        const lockerMenu = document.querySelector('.menu-item[data-target="smart-lockers"]');
        lockerMenu?.click();
        showToast("Choose a locker and click Add Money");
    });

    const loginForm = document.getElementById("loginForm");
    if (loginForm) {
        loginForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const name = document.getElementById("customerName").value.trim();
            const accountType = document.getElementById("accountType").value;
            const amount = Number(document.getElementById("initialAmount").value);
            if (!name || !accountType || !amount || amount <= 0) return;
            await apiCall("/session/init", {
                method: "POST",
                body: JSON.stringify({ name, account_type: accountType, amount })
            });
            const loginModal = document.getElementById("loginModal");
            if (loginModal) loginModal.classList.remove("active");
            const profileImg = document.querySelector(".profile img");
            if (profileImg) {
                profileImg.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0D47A1&color=fff`;
            }
            await refreshAllData();
            showToast("Session started");
        });
    }

    const addMoneyBtn = document.getElementById("addToLockerBtn");
    if (addMoneyBtn) {
        addMoneyBtn.addEventListener("contextmenu", async (event) => {
            event.preventDefault();
            const amount = Number(window.prompt("Add money to your main account (₹):", "1000"));
            if (!amount || amount <= 0) return;
            const accountTypeInput = window.prompt("Add money in which account? (savings/current)", appData?.primary_account_type || "savings");
            if (!accountTypeInput) return;
            const accountType = normalizeAccountType(accountTypeInput, appData?.primary_account_type || "savings");
            await apiCall("/accounts/deposit", {
                method: "POST",
                body: JSON.stringify({ amount, account_type: accountType })
            });
            await refreshAllData();
            showToast(`Money added to ${accountType} account`);
        });
    }

    const accountManageForm = document.getElementById("accountManageForm");
    if (accountManageForm) {
        accountManageForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const accountType = document.getElementById("manageAccountType").value;
            const amount = Number(document.getElementById("manageAmount").value);
            const makePrimary = document.getElementById("setPrimary").value === "yes";
            if (!accountType || amount < 0) return;
            await apiCall("/accounts/manage", {
                method: "POST",
                body: JSON.stringify({
                    account_type: accountType,
                    amount,
                    make_primary: makePrimary
                })
            });
            await refreshAllData();
            accountManageForm.reset();
            showToast(`${accountType} account updated`);
        });
    }

    // Calculator navigation
    document.querySelectorAll(".calc-nav-item:not(.disabled)").forEach((item) => {
        item.addEventListener("click", () => {
            document.querySelectorAll(".calc-nav-item").forEach((n) => n.classList.remove("active"));
            document.querySelectorAll(".calc-panel").forEach((p) => p.classList.remove("active"));
            item.classList.add("active");
            const target = item.getAttribute("data-calc");
            const panel = document.getElementById(`calc-${target}`);
            if (panel) panel.classList.add("active");
        });
    });

    const compoundForm = document.getElementById("compoundForm");
    if (compoundForm) {
        compoundForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const P = Number(document.getElementById("ciPrincipal").value || 0);
            const r = Number(document.getElementById("ciRate").value || 0) / 100;
            const t = Number(document.getElementById("ciYears").value || 0);
            const n = Number(document.getElementById("ciFreq").value || 1);
            if (P <= 0 || r <= 0 || t <= 0) return;
            const total = P * Math.pow(1 + r / n, n * t);
            const interest = total - P;
            showCompoundResult({ principal: P, total, interest });
        });
    }

    const budgetPageForm = document.getElementById("budgetPageForm");
    if (budgetPageForm) {
        budgetPageForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const salary = Number(document.getElementById("bpSalary").value || 0);
            const formula = document.getElementById("bpFormula").value || "50-30-20";
            if (salary <= 0) return;
            const [needsPct, investPct, savingsPct] = formula.split("-").map((x) => Number(x));
            const breakdown = {
                needsPct,
                investPct,
                savingsPct,
                needs: (needsPct / 100) * salary,
                invest: (investPct / 100) * salary,
                savings: (savingsPct / 100) * salary
            };
            showBudgetChart("budgetPageResult", salary, breakdown);
        });
    }

    const inflationPageForm = document.getElementById("inflationPageForm");
    if (inflationPageForm) {
        inflationPageForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const amount = Number(document.getElementById("ipAmount").value || 0);
            const r = Number(document.getElementById("ipReturn").value || 0) / 100;
            const i = Number(document.getElementById("ipInflation").value || 0) / 100;
            const years = Number(document.getElementById("ipYears").value || 0);
            if (amount <= 0 || years <= 0) return;
            const nominalFinal = amount * Math.pow(1 + r, years);
            const realRate = (1 + r) / (1 + i) - 1;
            const realFinal = amount * Math.pow(1 + realRate, years);
            showInflationChart("inflationPageResult", amount, nominalFinal, realFinal, years);
        });
    }

    const sipForm = document.getElementById("sipForm");
    if (sipForm) {
        sipForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const p = Number(document.getElementById("sipAmount").value || 0);
            const r = Number(document.getElementById("sipRate").value || 0) / 100 / 12;
            const years = Number(document.getElementById("sipYears").value || 0);
            const n = years * 12;
            if (p <= 0 || n <= 0) return;
            const fv = p * ((Math.pow(1 + r, n) - 1) / r) * (1 + r);
            const invested = p * n;
            const resEl = document.getElementById("sipResult");
            if (resEl) {
                resEl.innerHTML = `
                    <h4>SIP Result</h4>
                    <table>
                        <tr><th>Total Invested</th><td>${formatINR(invested.toFixed(0))}</td></tr>
                        <tr><th>Estimated Value</th><td>${formatINR(fv.toFixed(0))}</td></tr>
                    </table>
                `;
            }
        });
    }

    const emiForm = document.getElementById("emiForm");
    if (emiForm) {
        emiForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const P = Number(document.getElementById("emiPrincipal").value || 0);
            const r = Number(document.getElementById("emiRate").value || 0) / 100 / 12;
            const years = Number(document.getElementById("emiYears").value || 0);
            const n = years * 12;
            if (P <= 0 || r <= 0 || n <= 0) return;
            const emi = (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
            const total = emi * n;
            const interest = total - P;
            const resEl = document.getElementById("emiResult");
            if (resEl) {
                resEl.innerHTML = `
                    <h4>EMI Details</h4>
                    <table>
                        <tr><th>Monthly EMI</th><td>${formatINR(emi.toFixed(0))}</td></tr>
                        <tr><th>Total Interest</th><td>${formatINR(interest.toFixed(0))}</td></tr>
                        <tr><th>Total Payment</th><td>${formatINR(total.toFixed(0))}</td></tr>
                    </table>
                `;
            }
        });
    }

    const fdForm = document.getElementById("fdForm");
    if (fdForm) {
        fdForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const P = Number(document.getElementById("fdAmount").value || 0);
            const r = Number(document.getElementById("fdRate").value || 0) / 100;
            const years = Number(document.getElementById("fdYears").value || 0);
            if (P <= 0 || r <= 0 || years <= 0) return;
            const total = P * Math.pow(1 + r, years);
            const interest = total - P;
            const resEl = document.getElementById("fdResult");
            if (resEl) {
                resEl.innerHTML = `
                    <h4>FD Maturity</h4>
                    <table>
                        <tr><th>Maturity Amount</th><td>${formatINR(total.toFixed(0))}</td></tr>
                        <tr><th>Interest Earned</th><td>${formatINR(interest.toFixed(0))}</td></tr>
                    </table>
                `;
            }
        });
    }

    const siForm = document.getElementById("siForm");
    if (siForm) {
        siForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const P = Number(document.getElementById("siPrincipal").value || 0);
            const r = Number(document.getElementById("siRate").value || 0) / 100;
            const t = Number(document.getElementById("siYears").value || 0);
            if (P <= 0 || r <= 0 || t <= 0) return;
            const interest = P * r * t;
            const total = P + interest;
            const resEl = document.getElementById("siResult");
            if (resEl) {
                resEl.innerHTML = `
                    <h4>Simple Interest</h4>
                    <table>
                        <tr><th>Interest</th><td>${formatINR(interest.toFixed(0))}</td></tr>
                        <tr><th>Total Amount</th><td>${formatINR(total.toFixed(0))}</td></tr>
                    </table>
                `;
            }
        });
    }

    const taxForm = document.getElementById("taxForm");
    if (taxForm) {
        taxForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const income = Number(document.getElementById("taxIncome").value || 0);
            if (income <= 0) return;
            let tax = 0;
            if (income > 1000000) {
                tax += (income - 1000000) * 0.3;
            }
            if (income > 500000) {
                tax += Math.min(income, 1000000) - 500000 * 0.2;
            }
            if (income > 250000) {
                tax += Math.min(income, 500000) - 250000 * 0.05;
            }
            const effective = (tax / income) * 100 || 0;
            const resEl = document.getElementById("taxResult");
            if (resEl) {
                resEl.innerHTML = `
                    <h4>Estimated Tax</h4>
                    <table>
                        <tr><th>Tax Payable</th><td>${formatINR(tax.toFixed(0))}</td></tr>
                        <tr><th>Effective Rate</th><td>${effective.toFixed(2)}%</td></tr>
                    </table>
                `;
            }
        });
    }

    const salaryForm = document.getElementById("salaryForm");
    if (salaryForm) {
        salaryForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const ctc = Number(document.getElementById("salCtc").value || 0);
            if (ctc <= 0) return;
            const basic = 0.4 * ctc;
            const hra = 0.2 * ctc;
            const allowances = 0.3 * ctc;
            const pf = 0.1 * ctc;
            const resEl = document.getElementById("salaryResult");
            if (resEl) {
                resEl.innerHTML = `
                    <h4>Indicative Breakup</h4>
                    <table>
                        <tr><th>Basic</th><td>${formatINR(basic.toFixed(0))}</td></tr>
                        <tr><th>HRA</th><td>${formatINR(hra.toFixed(0))}</td></tr>
                        <tr><th>Allowances</th><td>${formatINR(allowances.toFixed(0))}</td></tr>
                        <tr><th>PF</th><td>${formatINR(pf.toFixed(0))}</td></tr>
                    </table>
                `;
            }
        });
    }

    const loanForm = document.getElementById("loanForm");
    if (loanForm) {
        loanForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const salary = Number(document.getElementById("loanSalary").value || 0);
            const obligations = Number(document.getElementById("loanObligations").value || 0);
            const rateAnnual = Number(document.getElementById("loanRate").value || 0);
            const tenureYears = Number(document.getElementById("loanTenure").value || 0);
            if (salary <= 0 || rateAnnual <= 0 || tenureYears <= 0) return;

            const maxAffordableEmi = Math.max(0, salary * 0.5 - obligations);
            const r = rateAnnual / 100 / 12;
            const n = tenureYears * 12;
            let eligible = 0;
            if (maxAffordableEmi > 0) {
                eligible = (maxAffordableEmi * (Math.pow(1 + r, n) - 1)) / (r * Math.pow(1 + r, n));
            }
            const resEl = document.getElementById("loanResult");
            if (resEl) {
                resEl.innerHTML = `
                    <h4>Loan Eligibility</h4>
                    <table>
                        <tr><th>Max Affordable EMI</th><td>${formatINR(maxAffordableEmi.toFixed(0))}</td></tr>
                        <tr><th>Estimated Eligible Loan</th><td>${formatINR(eligible.toFixed(0))}</td></tr>
                    </table>
                `;
            }
        });
    }

    const createSharedLockerForm = document.getElementById("createSharedLockerForm");
    if (createSharedLockerForm) {
        createSharedLockerForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const name = document.getElementById("sharedLockerName").value.trim();
            const phonesRaw = document.getElementById("sharedPhones").value.trim();
            const phones = phonesRaw ? phonesRaw.split(",").map((p) => p.trim()).filter(Boolean) : [];
            if (!name) return;
            await apiCall("/shared-lockers", {
                method: "POST",
                body: JSON.stringify({ name, phones })
            });
            createSharedLockerForm.reset();
            await refreshAllData();
            showToast("Shared locker created with invite links");
        });
    }

    const acceptInviteForm = document.getElementById("acceptInviteForm");
    if (acceptInviteForm) {
        acceptInviteForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const token = extractInviteToken(document.getElementById("inviteToken").value);
            const memberName = document.getElementById("inviteMemberName").value.trim();
            if (!token || !memberName) return;
            try {
                await apiCall("/shared-lockers/accept", {
                    method: "POST",
                    body: JSON.stringify({ token, member_name: memberName })
                });
                acceptInviteForm.reset();
                await refreshAllData();
                showToast("Invite accepted and member added");
            } catch (e) {
                showToast(`Accept failed: ${e.message}`);
            }
        });
    }

    try {
        await refreshAllData();
    } catch (_error) {
        showToast("Start Python server: python3 app.py");
    }
});
