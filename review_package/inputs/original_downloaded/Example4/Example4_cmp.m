%test by Lei in July 2018
clear all
close all
clc

figure (1)
load node.out
load node1.out
load node2.out
load node3.out
load node4.out

a= load('ddmCore9epsco.out');
plot(a(3:end,1)-3,a(3:end,2),'linewidth',2)
hold on
plot(node(3:end,1)-3,(node1(3:end,2)-node(3:end,2))/(-0.01*0.005),'--r','linewidth',2)
plot(node(3:end,1)-3,(node2(3:end,2)-node(3:end,2))/(-0.001*0.005),'g','linewidth',2)
plot(node(3:end,1)-3,(node3(3:end,2)-node(3:end,2))/(-0.0001*0.005),'k','linewidth',2)
plot(node(3:end,1)-3,(node4(3:end,2)-node(3:end,2))/(-0.00001*0.005),':','linewidth',2)
legend('DDM','0.01','0.001','0.001','0.0001')
%title('Horizontal displacement sensitivity of node 9 with respect to parameter "epsc0" of material "concrete01" ','fontsize',14)

xlabel('Time [sec]')
ylabel('\partialu_9/\partial\epsilon_0')
set(get(gca,'ylabel'),'Fontsize',14) 
set(get(gca,'xlabel'),'Fontsize',14) 
set(gca,'Fontsize',14) 



figure(2)
a= load('ddmCore14epsco.out');
plot(a(3:end,1)-3,a(3:end,2),'linewidth',2)
hold on
plot(node(3:end,1)-3,(node1(3:end,8)-node(3:end,8))/(-0.01*0.005),'--r','linewidth',2)
plot(node(3:end,1)-3,(node2(3:end,8)-node(3:end,8))/(-0.001*0.005),'g','linewidth',2)
plot(node(3:end,1)-3,(node3(3:end,8)-node(3:end,8))/(-0.0001*0.005),'k','linewidth',2)
plot(node(3:end,1)-3,(node4(3:end,8)-node(3:end,8))/(-0.00001*0.005),':','linewidth',2)
legend('DDM','0.01','0.001','0.001','0.0001')
%title('Horizontal displacement sensitivity of node 14 with respect to parameter "epsc0" of material "concrete01" ','fontsize',14)
xlabel('Time [sec]')
ylabel('\partialu_{14}/\partial\epsilon_0')
set(get(gca,'ylabel'),'Fontsize',14) 
set(get(gca,'xlabel'),'Fontsize',14) 
set(gca,'Fontsize',14) 



figure(3)
load nodeE1.out
load nodeE2.out
load nodeE3.out
load nodeE4.out

a= load('ddmSteel9E.out');
plot(a(3:end,1)-3,a(3:end,2))
hold on
plot(node(3:end,1)-3,(nodeE1(3:end,2)-node(3:end,2))/(0.01*2.1e8),'--r','linewidth',2)
plot(node(3:end,1)-3,(nodeE2(3:end,2)-node(3:end,2))/(0.001*2.1e8),'g','linewidth',2)
plot(node(3:end,1)-3,(nodeE3(3:end,2)-node(3:end,2))/(0.0001*2.1e8),'k','linewidth',2)
plot(node(3:end,1)-3,(nodeE4(3:end,2)-node(3:end,2))/(0.00001*2.1e8),':','linewidth',2)
legend('DDM','0.01','0.001','0.001','0.0001')
%title('Horizontal displacement sensitivity of node 9 with respect to parameter "E" of material "steel01" ','fontsize',14)
xlabel('Time [sec]')
ylabel('\partialu_9/\partialE')
set(get(gca,'ylabel'),'Fontsize',14) 
set(get(gca,'xlabel'),'Fontsize',14) 
set(gca,'Fontsize',14) 
