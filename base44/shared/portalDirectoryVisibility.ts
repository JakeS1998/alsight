// Hide the retired portal identity from directory searches without changing historical authorship.
export const retiredPortalEmail = 'jakesavage31@gmail.com';
export const retiredPortalUserId = '6ab62433a194f918c54c824a';
export const portalDirectoryQuery = { email: { $ne: retiredPortalEmail } };
export const isPortalDirectoryUser = user => Boolean(user && user.id !== retiredPortalUserId && user.email?.trim().toLowerCase() !== retiredPortalEmail);