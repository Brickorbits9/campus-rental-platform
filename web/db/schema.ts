import
{
    integer,
    sqliteTable,
    text
}
from 'drizzle-orm/sqlite-core';

export const rentalWorkspaces = sqliteTable('rental_workspaces',
{
    id: text('id').primaryKey(),
    state: text('state').notNull(),
    role: text('role').notNull().default('guest'),
    revision: integer('revision').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
});
