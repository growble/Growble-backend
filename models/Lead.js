const mongoose = require("mongoose");

const LeadSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    workspaceOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true
    },

    name: {
      type: String,
      required: true,
      trim: true
    },

    phone: {
  type: String,
  required: true,
  trim: true
},

    email: {
      type: String,
      lowercase: true,
      trim: true
    },

    source: {
      type: String,
      enum: ["website", "whatsapp", "facebook", "manual", "other"],
      default: "manual"
    },

    metaLeadId: {
      type: String
    },

    status: {
      type: String,
      enum: ["new", "qualified", "proposal", "negotiation", "closed_won", "closed_lost"],
      default: "new"
    },

    notes: {
      type: String
    },

    lastContactedAt: {
      type: Date
    },

    nextFollowUpAt: {
      type: Date
    },
lostReason: {
  type: String,
  enum: ["expensive", "competitor", "not_interested", "no_response"],
  default: null
},

owner: {
  type: mongoose.Schema.Types.ObjectId,
  ref: "User",
  default: null,
  index: true
},
dealValue: {
  type: Number,
  default: 0,
  min: 0
},
expectedCloseDate: {
  type: Date,
  default: null
},
campaign: {
  type: String,
  trim: true,
  default: ""
},
customFields: {
  type: Map,
  of: mongoose.Schema.Types.Mixed,
  default: {}
},
tasks: [
  {
    title: { type: String, required: true, trim: true },
    dueAt: Date,
    completed: { type: Boolean, default: false },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    createdAt: { type: Date, default: Date.now },
    completedAt: Date
  }
],

    // 👑 ADD HERE (INSIDE SCHEMA)
    activityLog: [
      {
        action: String,
        date: { type: Date, default: Date.now }
      }
    ],
followUpStep: {
  type: Number,
  default: 0
},
lastMessageAt: Date,
replied: {
  type: Boolean,
  default: false
},
whatsappOptIn: {
  type: Boolean,
  default: false
},
whatsappOptInRecordedAt: {
  type: Date,
  default: null
},
whatsappOptedOut: {
  type: Boolean,
  default: false
},
humanTakeover: {
  type: Boolean,
  default: false
},

requirement: {
  type: String,
  default: ""
},

budget: {
  type: String,
  default: ""
},

timeline: {
  type: String,
  default: ""
},

industry: {
  type: String,
  default: ""
},

qualificationScore: {
  type: Number,
  default: 0
},

conversation: [
  {
    role: String,
    content: String,
    providerMessageId: String,
    replyToMessageId: String,
    createdAt: {
      type: Date,
      default: Date.now
    }
  }
],

ownerAlertSent: {
  type: Boolean,
  default: false
},

demoRequested: {
  type: Boolean,
  default: false
},

callbackRequested: {
  type: Boolean,
  default: false
},

demoDate: {
  type: String,
  default: ""
},

demoTime: {
  type: String,
  default: ""
},

// AI Fields
aiScore: {
  type: Number,
  default: 0
},

aiSummary: {
  type: String,
  default: ""
},

aiNextAction: {
  type: String,
  default: ""
},

aiSentiment: {
  type: String,
  enum: ["positive","neutral","negative"],
  default: "neutral"
},

aiLeadTemperature: {
  type: String,
  enum: ["cold","warm","hot"],
  default: "cold"
}
  },
  {
    timestamps: true
  }
);
// ✅ Unique phone per user (compound index)
LeadSchema.index({ user: 1, phone: 1 }, { unique: true });
LeadSchema.index({ workspaceOwner: 1, phone: 1 });
LeadSchema.index(
  { user: 1, metaLeadId: 1 },
  {
    unique: true,
    partialFilterExpression: { metaLeadId: { $type: "string" } }
  }
);

module.exports = mongoose.models.Lead || mongoose.model("Lead", LeadSchema);
