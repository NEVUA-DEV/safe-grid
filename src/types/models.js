/**
 * Definisi JSDoc @typedef inti SafeGrid Depok untuk bantuan autocomplete &
 * pengecekan struktur properti antar-komponen dan store tanpa overhead kompilasi.
 */

/**
 * @typedef {'macet' | 'banjir' | 'sampah' | 'keamanan' | 'rth'} ReportCategory
 * @typedef {'rendah' | 'sedang' | 'tinggi'} ReportSeverity
 * @typedef {'aktif' | 'selesai' | 'ditolak'} ReportStatus
 * @typedef {'barat' | 'tengah' | 'timur'} DepokRegion
 */

/**
 * @typedef {Object} Report
 * @property {string} id
 * @property {string} title
 * @property {string} description
 * @property {ReportCategory} category
 * @property {string} district
 * @property {DepokRegion} region
 * @property {ReportSeverity} severity
 * @property {number} lat
 * @property {number} lng
 * @property {boolean} anonymous
 * @property {Record<string, any>} [details]
 * @property {string} [imageUrl]
 * @property {boolean} [hasPhoto]
 * @property {number} upvotes
 * @property {number} resolveVotes
 * @property {boolean} verified
 * @property {ReportStatus} status
 * @property {string} [adminNote]
 * @property {any} [createdAt]
 * @property {any} [updatedAt]
 */

/**
 * @typedef {Object} Facility
 * @property {string} id
 * @property {string} name
 * @property {'krl'|'lrt'|'brt'|'terminal'|'mall'|'pasar'|'supermarket'|'taman'|'rs'|'sekolah'} type
 * @property {'transport'|'shopping'|'green'|'health'|'education'} group
 * @property {string} district
 * @property {DepokRegion} region
 * @property {number} lat
 * @property {number} lng
 * @property {number} [mapsLat]
 * @property {number} [mapsLng]
 * @property {string} [address]
 * @property {string} [coordSource]
 * @property {boolean} [bordering]
 * @property {{ lift?: boolean, wheelchair?: boolean, transit?: boolean, parking?: boolean }} [a11y]
 */

/**
 * @typedef {Object} FacilityPulse
 * @property {'lancar' | 'ramai' | 'padat' | 'banjir'} status
 * @property {number} count
 * @property {any} updatedAt
 */

/**
 * @typedef {Object} CityEvent
 * @property {string} id
 * @property {string} title
 * @property {string} description
 * @property {string} category
 * @property {'upcoming' | 'ongoing' | 'completed' | 'cancelled'} status
 * @property {string} district
 * @property {DepokRegion} region
 * @property {number} lat
 * @property {number} lng
 * @property {number} startAt
 * @property {number} endAt
 * @property {string} locationName
 * @property {string} [organizer]
 * @property {boolean} [isFree]
 * @property {boolean} [featured]
 * @property {number} [rsvpCount]
 */

/**
 * @typedef {Object} ForumThread
 * @property {string} id
 * @property {string} title
 * @property {string} body
 * @property {'isu' | 'lingkungan' | 'transportasi' | 'rekomendasi' | 'tanya' | 'obrolan'} category
 * @property {string} district
 * @property {string} region
 * @property {string} [imageUrl]
 * @property {boolean} [hasPhoto]
 * @property {string} authorUid
 * @property {string} authorName
 * @property {string} [authorPhoto]
 * @property {number} replyCount
 * @property {number} likeCount
 * @property {boolean} pinned
 * @property {boolean} locked
 * @property {any} createdAt
 * @property {any} lastActivityAt
 */

/**
 * @typedef {Object} KelurahanItem
 * @property {string} id
 * @property {string} name
 * @property {string} district
 * @property {number} lat
 * @property {number} lng
 * @property {string} [keywords]
 * @property {'kelurahan' | 'corridor'} [areaType]
 */

/**
 * @typedef {Object} DepokWeather
 * @property {number} temperatureC
 * @property {number} precipitationMm
 * @property {number} windKmh
 * @property {number} weatherCode
 * @property {string} labelKey
 * @property {boolean} floodWatch
 * @property {'normal' | 'medium' | 'high'} severity
 */

export {}
