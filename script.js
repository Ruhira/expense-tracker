
// =====================================
// PERSONAL EXPENSE TRACKER
// Phase 4: Search and Edit
// =====================================

// 1. Get HTML Elements
const transactionForm = document.getElementById("transaction-form");

const descriptionInput = document.getElementById("description");
const amountInput = document.getElementById("amount");
const dateInput = document.getElementById("date");
const typeInput = document.getElementById("type");

const balanceDisplay = document.getElementById("balance");
const incomeDisplay = document.getElementById("income");
const expensesDisplay = document.getElementById("expenses");

const transactionList = document.getElementById("transaction-list");
const searchInput = document.getElementById("search");

const formTitle = document.getElementById("form-title");
const submitButton = document.getElementById("submit-button");
const cancelEditButton = document.getElementById("cancel-edit");

// 2. Track which transaction is being edited
let editingTransactionId = null;

// 3. Get Today's Date
function getTodayDate() {
    const today = new Date();

    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

// 4. Set Default Date
dateInput.value = getTodayDate();

// 5. Load Saved Transactions
let transactions = [];

try {
    const savedTransactions = localStorage.getItem("transactions");

    transactions = savedTransactions
        ? JSON.parse(savedTransactions)
        : [];

    if (!Array.isArray(transactions)) {
        transactions = [];
    }

} catch (error) {
    console.error("Could not load transactions:", error);
    transactions = [];
}

// 6. Format Money
function formatMoney(amount) {
    return new Intl.NumberFormat("en-RW").format(amount) + " RWF";
}

// 7. Format Date
function formatDate(dateString) {

    if (!dateString) {
        return "Date not recorded";
    }

    const parts = dateString.split("-");

    if (parts.length !== 3) {
        return "Date not recorded";
    }

    const date = new Date(
        Number(parts[0]),
        Number(parts[1]) - 1,
        Number(parts[2])
    );

    return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

// 8. Save Transactions
function saveTransactions() {

    try {
        localStorage.setItem(
            "transactions",
            JSON.stringify(transactions)
        );

    } catch (error) {
        console.error("Saving error:", error);
        alert("Could not save transactions. Check browser storage.");
    }
}

// 9. Update Financial Summary
function updateSummary() {

    const income = transactions
        .filter(transaction => transaction.type === "income")
        .reduce((total, transaction) => total + transaction.amount, 0);

    const expenses = transactions
        .filter(transaction => transaction.type === "expense")
        .reduce((total, transaction) => total + transaction.amount, 0);

    const balance = income - expenses;

    balanceDisplay.textContent = formatMoney(balance);
    incomeDisplay.textContent = formatMoney(income);
    expensesDisplay.textContent = formatMoney(expenses);
}

// 10. Display Transactions
function displayTransactions() {

    transactionList.innerHTML = "";

    const searchTerm = searchInput.value.trim().toLowerCase();

    const filteredTransactions = transactions.filter(transaction =>
        transaction.description.toLowerCase().includes(searchTerm)
    );

    if (filteredTransactions.length === 0) {

        const message = document.createElement("li");
        message.className = "empty-message";

        message.textContent = transactions.length === 0
            ? "No transactions yet. Add your first transaction!"
            : "No matching transactions found.";

        transactionList.appendChild(message);

        return;
    }

    filteredTransactions.forEach(transaction => {

        // Transaction container
        const listItem = document.createElement("li");
        listItem.className = "transaction-item";

        // Transaction details
        const details = document.createElement("div");
        details.className = "transaction-details";

        const title = document.createElement("strong");
        title.textContent = transaction.description;

        const category = document.createElement("small");
        category.textContent =
            transaction.type === "income" ? "Income" : "Expense";

        const date = document.createElement("small");
        date.textContent = formatDate(transaction.date);

        details.appendChild(title);
        details.appendChild(category);
        details.appendChild(date);

        // Amount
        const amount = document.createElement("span");

        amount.className =
            transaction.type === "income"
                ? "transaction-income"
                : "transaction-expense";

        const sign =
            transaction.type === "income" ? "+" : "-";

        amount.textContent =
            sign + formatMoney(transaction.amount);

        // Action buttons container
        const actions = document.createElement("div");
        actions.className = "transaction-actions";

        // Edit button
        const editButton = document.createElement("button");

        editButton.type = "button";
        editButton.className = "edit-button";
        editButton.textContent = "Edit";

        editButton.addEventListener("click", function () {
            editTransaction(transaction.id);
        });

        // Delete button
        const deleteButton = document.createElement("button");

        deleteButton.type = "button";
        deleteButton.className = "delete-button";
        deleteButton.textContent = "Delete";

        deleteButton.addEventListener("click", function () {
            deleteTransaction(transaction.id);
        });

        actions.appendChild(editButton);
        actions.appendChild(deleteButton);

        // Add everything to the list item
        listItem.appendChild(details);
        listItem.appendChild(amount);
        listItem.appendChild(actions);

        transactionList.appendChild(listItem);
    });
}

// 11. Add or Update Transaction
transactionForm.addEventListener("submit", function(event) {

    event.preventDefault();

    const description = descriptionInput.value.trim();
    const amount = Number(amountInput.value);
    const date = dateInput.value;
    const type = typeInput.value;

    // Validate description
    if (!description) {
        alert("Please enter a transaction description.");
        return;
    }

    // Validate amount
    if (!Number.isSafeInteger(amount) || amount <= 0) {
        alert("Please enter a valid positive amount.");
        return;
    }

    // Validate date
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        alert("Please select a valid transaction date.");
        return;
    }

    // Validate transaction type
    if (!["income", "expense"].includes(type)) {
        alert("Please select a valid transaction type.");
        return;
    }

    if (editingTransactionId !== null) {

        // Update existing transaction
        transactions = transactions.map(transaction => {

            if (transaction.id === editingTransactionId) {

                return {
                    ...transaction,
                    description: description,
                    amount: amount,
                    date: date,
                    type: type
                };
            }

            return transaction;
        });

    } else {

        // Create new transaction
        const newTransaction = {
            id: Date.now().toString() + Math.random().toString(16).slice(2),
            description: description,
            amount: amount,
            date: date,
            type: type
        };

        transactions.push(newTransaction);
    }

    // Save and refresh application
    saveTransactions();
    updateSummary();
    displayTransactions();

    // Reset form
    resetForm();
});

// 12. Edit Transaction
function editTransaction(id) {

    const transaction = transactions.find(
        item => item.id === id
    );

    if (!transaction) {
        return;
    }

    editingTransactionId = id;

    descriptionInput.value = transaction.description;
    amountInput.value = transaction.amount;
    dateInput.value = transaction.date || getTodayDate();
    typeInput.value = transaction.type;

    formTitle.textContent = "Edit Transaction";
    submitButton.textContent = "Update Transaction";
    cancelEditButton.hidden = false;

    descriptionInput.focus();

    // Bring the form into view
    transactionForm.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
}

// 13. Reset Form
function resetForm() {

    transactionForm.reset();

    editingTransactionId = null;

    formTitle.textContent = "Add New Transaction";
    submitButton.textContent = "Add Transaction";

    cancelEditButton.hidden = true;

    dateInput.value = getTodayDate();
}

// 14. Cancel Editing
cancelEditButton.addEventListener("click", function() {
    resetForm();
});

// 15. Delete Transaction
function deleteTransaction(id) {

    transactions = transactions.filter(
        transaction => transaction.id !== id
    );

    if (editingTransactionId === id) {
        resetForm();
    }

    saveTransactions();
    updateSummary();
    displayTransactions();
}

// 16. Search Transactions
searchInput.addEventListener("input", function() {
    displayTransactions();
});

// 17. Initialize Application
updateSummary();
displayTransactions();
