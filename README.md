# 🚆 SmartRail 2.0 – Intelligent Railway Journey Management System

**Your Journey. Anticipated. Protected.**

SmartRail 2.0 is an intelligent railway journey management platform designed to improve the Indian railway passenger experience through smart train search, connecting journey recommendations, AI-powered assistance and proactive journey disruption analysis.

Unlike conventional railway reservation interfaces, SmartRail focuses on helping passengers not only plan their journeys but also understand and manage potential disruptions through its flagship **Journey Rescue Engine**.

---

## ✨ Key Features

### 🚉 1. Indian Railway Train Search
- Search trains between Indian railway stations.
- View train schedules, fares and travel classes.
- Explore direct and connecting journeys.
- View intermediate stations and interchange information.

### 🔗 2. Connecting Journey Planner
- Find journeys involving one or two interchanges.
- Display connecting train details.
- Calculate transfer waiting time.
- Display combined journey duration and estimated fare.

### 🤖 3. AI-Powered Booking Assistant
- Natural-language railway assistance.
- Train search and journey-related queries.
- Booking and PNR assistance.
- Backend-connected operations with passenger confirmation.

### 🎫 4. Passenger Booking Management
- Passenger registration and authentication.
- Booking management.
- PNR enquiry.
- E-ticket generation.
- Cancellation and simulated refund management.

### 📍 5. Live Journey Tracking
- Journey route visualisation.
- Upcoming station information.
- Journey status display.
- Smart stop reminders.
- Clearly labelled demonstration tracking when genuine live data is unavailable.

### 🛟 6. Journey Rescue Engine
**SmartRail's flagship feature.**

Designed to help passengers identify potentially missed connecting trains due to journey disruptions.

Capabilities include:
- Connection feasibility analysis.
- Transfer-time calculation.
- Delay scenario analysis.
- Connection risk classification.
- Safe, At Risk, Critical, Missed and Unknown states.
- Demonstration scenarios for testing different railway disruptions.

### 🛠️ 7. Admin Dashboard
- Train management.
- Station management.
- Route and schedule management.
- Coach and seat inventory management.
- Passenger and booking management.

### 🔐 8. Security and Reliability
- Authentication and role-based access.
- Passenger-level booking access restrictions.
- Backend input validation.
- Booking and cancellation consistency.
- Error handling and transaction protection.

---

## 🧰 Technology Stack

The project uses a modern full-stack application architecture.

Update this section to match the exact dependencies and services used in the final implementation.

- **Frontend:** React, TypeScript
- **Styling:** Tailwind CSS
- **AI Integration:** Google Gemini
- **Backend:** Application server and backend services
- **Database:** Configured application database
- **Authentication:** Configured authentication service
- **Development Environment:** Google AI Studio

---

## 🏗️ System Modules

```text
SmartRail 2.0
│
├── Passenger Authentication
│
├── Train Search & Discovery
│   ├── Direct Train Search
│   └── Connecting Journey Search
│
├── AI Booking Assistant
│
├── Passenger Booking Management
│   ├── PNR Enquiry
│   ├── E-Ticket
│   └── Cancellation
│
├── Live Journey Tracking
│
├── Journey Rescue Engine
│   ├── Connection Analysis
│   ├── Transfer Buffer Calculation
│   └── Risk Classification
│
└── Admin Dashboard
    ├── Train Management
    ├── Station Management
    ├── Schedule Management
    └── Booking Management
```

---

## 🛟 Journey Rescue – How It Works

Journey Rescue evaluates whether a passenger can realistically make a connecting train.

It considers:

1. Expected arrival time of the incoming train.
2. Scheduled departure time of the connecting train.
3. Minimum required interchange time.
4. Available transfer buffer.

**Connection Buffer:**

`Connecting Train Departure − Expected Arrival − Required Transfer Time`

The system classifies the connection into different risk categories to help passengers understand their journey situation.

Demonstration scenarios allow the engine to be tested with different delay conditions without requiring live railway data.

---

## 🎨 Design Philosophy

SmartRail follows an Indian railway station-inspired interface.

- Deep railway blue.
- Warm ivory.
- Signal yellow.
- Railway green.
- Timetable-inspired layouts.
- Railway route visualisations.
- Responsive passenger interface.

---

## ⚙️ Running the Project

1. Clone the repository:

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
```

2. Navigate to the project directory:

```bash
cd SmartRail
```

3. Install the project dependencies using the package manager and instructions specified in the project.

4. Configure the required environment variables and API credentials.

5. Start the development server using the project's configured start script.

6. Open the local application URL displayed in the terminal.

**Note:** Refer to the project configuration files and environment variable template for exact setup instructions.

---

## ⚠️ Project Disclaimer

SmartRail 2.0 is an academic demonstration and software development project.

- It is not an official Indian Railways or IRCTC application.
- Sample train, booking and payment information may be simulated.
- Demonstration tracking does not represent genuine railway GPS tracking.
- E-tickets generated by this application are not valid for official railway travel.
- Real railway data integration requires authorised data providers.

---

## 🚀 Future Scope

Potential future improvements include:
- Authorised real-time railway data integration.
- More advanced journey disruption analysis.
- Improved passenger accessibility.
- Expanded regional-language support.
- Integration with official railway services where permitted.

---

## 👩‍💻 Project Information

**Project Name:** SmartRail 2.0

**Domain:** Full-Stack Development | Artificial Intelligence | Railway Management

**Project Type:** Academic Software Development Project

**Developed using:** Google AI Studio and supporting development technologies.

---

### SmartRail 2.0

*Making railway journeys smarter, more informed and better prepared for disruptions.* 🚆
