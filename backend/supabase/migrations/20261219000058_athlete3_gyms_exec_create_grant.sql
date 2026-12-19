-- Para cambiar el dueño de una función a athlete3_gym_exec, ese rol necesita CREATE en el esquema.
-- Se quita al terminar la parte 3 (los dueños se quedan).
grant create on schema athlete3, athlete3_private to athlete3_gym_exec;
