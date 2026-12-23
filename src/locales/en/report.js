export default {
  "report": {
    "title": "Report a City Issue",
    "moderationNotice": "To prevent prank or spam reports, every submission is reviewed and verified by an administrator before appearing on the public map.",
    "category": "Issue category",
    "titleLabel": "Short title",
    "titlePh": "e.g. Flooding at Sawangan junction",
    "desc": "Description",
    "descPh": "Describe the condition, time and impact…",
    "photoLabel": "Photo Evidence (Optional)",
    "photoHint": "JPG, PNG, or WebP (max 8 MB · auto-compressed & EXIF GPS stripped)",
    "photoPick": "Choose / Take Photo",
    "photoRemove": "Remove photo",
    "photoProcessing": "Compressing photo…",
    "errPhotoType": "Photo must be JPG, PNG, or WebP (SVG is not allowed).",
    "errPhotoSize": "Photo file is too large (maximum 8 MB).",
    "dupTitle": "Similar active report found nearby",
    "dupDesc": "There is already an active report of the same category within 150 m. You can upvote (+1) it to avoid duplicates, or continue if this is a separate issue.",
    "dupAction": "View & Upvote (+1)",
    "dupDist": "{m} m from this point",
    "location": "Location",
    "useGps": "Use GPS",
    "pickMap": "Pick on map",
    "noLocation": "No location yet. Use GPS or pick on the map.",
    "district": "District",
    "anonymous": "Submit anonymously",
    "anonForced": "Safety reports are always anonymous & shown as a radius zone for privacy.",
    "captcha": "Anti-bot verification",
    "submit": "Submit Report",
    "submitting": "Submitting…",
    "successPending": "Report submitted! It is pending admin verification before appearing on the public map.",
    "needLogin": "Verify & sign in to report",
    "needLoginDesc": "Anyone can view the map without signing in. Complete Cloudflare Turnstile verification and sign in with Google to submit a report or update Crowd Pulse.",
    "errTitle": "Title must be at least 5 characters.",
    "errLocation": "Choose a location inside the Depok City boundary.",
    "errCaptcha": "Please complete the anti-bot check first.",
    "errCaptchaFail": "Anti-bot verification failed or rejected by server. Try again.",
    "errServerAdmin": "Server submission endpoint is missing Firebase Service Account credentials.",
    "errCooldown": "Please wait {s} seconds before sending another report.",
    "errHourlyQuota": "Hourly limit of 10 reports reached. Please try again later.",
    "errDailyQuota": "Daily limit of 30 reports reached. Please try again tomorrow.",
    "peakTime": "Peak hours",
    "peak": {
      "pagi": "Morning (commute)",
      "sore": "Evening (commute home)",
      "malam": "Night",
      "sepanjang_hari": "All day"
    },
    "waterLevel": "Estimated water height (cm)",
    "cause": "Cause",
    "causes": {
      "hujan": "Heavy rain",
      "saluran_tersumbat": "Drain blocked by waste",
      "luapan_kali": "River overflow"
    },
    "priority": "Priority flag",
    "priorities": {
      "normal": "Normal",
      "prioritas": "Priority",
      "darurat": "Emergency"
    },
    "pickupIssue": "Collection queue problem",
    "incidentType": "Incident type",
    "incidents": {
      "begal": "Mugging",
      "curanmor": "Motorbike theft",
      "tawuran": "Street brawl",
      "minim_lampu": "Poor street lighting",
      "parkir_liar": "Illegal parking"
    },
    "timeOfDay": "Risky time",
    "times": {
      "siang": "Daytime",
      "malam": "Night",
      "dini_hari": "Early morning"
    },
    "rating": "Facility condition rating",
    "facilities": "Available facilities",
    "facilityOpts": {
      "jogging": "Jogging track",
      "bermain": "Playground",
      "toilet": "Toilet",
      "tempat_duduk": "Seating"
    }
  },
  "detail": {
    "confirm": "Confirm (+1)",
    "resolve": "Resolved",
    "supporters": "{n} citizens confirmed",
    "resolveVotes": "{n} citizens say it is resolved",
    "anonymous": "Anonymous",
    "citizen": "Citizen",
    "adminNote": "Admin response",
    "zoneNote": "Shown as a ±{m} m radius zone (not an exact address) for privacy.",
    "linkCopied": "Link copied",
    "details": "Details",
    "waitingAdmin": "Waiting for an admin to mark it resolved",
    "pendingAdminReview": "This report is awaiting admin verification and is not yet visible on the public map.",
    "expandSheet": "Expand detail sheet",
    "collapseSheet": "Collapse detail sheet",
    "loadingPhoto": "Loading photo evidence…"
  },
  "draft": {
    "autosaved": "Draft auto-saved on this device",
    "restored": "Previous report draft restored",
    "resetBtn": "Reset Draft",
    "resetDone": "Report draft cleared."
  },
  "timeline": {
    "heading": "Report Handling Timeline",
    "submitted": "Report Submitted",
    "pendingMod": "Awaiting Moderator Verification",
    "verifiedMod": "Verified & Published",
    "rejectedMod": "Rejected by Moderator",
    "inProgress": "Active Monitoring ({n} resolved votes)",
    "resolvedDone": "Issue Marked Resolved"
  },
  "escalation": {
    "title": "Official Depok City Escalation Channels",
    "laporBtn": "Forward to SP4N-LAPOR!",
    "laporCopied": "Report template copied! Paste it into the SP4N-LAPOR! form.",
    "call112Btn": "Depok Emergency 112"
  }
}
