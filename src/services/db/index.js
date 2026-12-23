import { auth, db } from '../../lib/firebase'
import { createPhotosDb } from '../../lib/db/photosDb'
import { createForumDb, FORUM_PAGE_SIZE, FORUM_NOTIF_LIMIT } from '../../lib/db/forumDb'
import { mapDoc, createApiError, ensureDb, runAdminWrite } from './core'
import { reportsDb, REPORT_PAGE_SIZE } from './reports'
import { pulseAndFacilitiesDb } from './pulse'
import { communityDb } from './community'
import { usersDb } from './users'

export { REPORT_PAGE_SIZE, FORUM_PAGE_SIZE, FORUM_NOTIF_LIMIT }

const photosDb = createPhotosDb({ auth, db })
const forumDb = createForumDb({ auth, db, mapDoc, createApiError, ensureDb, runAdminWrite })

export const firebaseDb = {
  ...photosDb,
  ...forumDb,
  ...reportsDb,
  ...pulseAndFacilitiesDb,
  ...communityDb,
  ...usersDb,
}
